// @ts-check
import { at, fail, git, gitOrNull, under } from './bank.mjs';

const PATHS_FILE = 'bank.paths.json';
const WORKSPACE_FILE = 'pnpm-workspace.yaml';

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

/**
 * @param {string} sha
 * @param {string} path
 * @returns {string | undefined}
 */
const blob = (sha, path) =>
  gitOrNull(['cat-file', '-p', `${sha}:${path}`], {
    maxBuffer: 16 * 1024 * 1024,
  });

/**
 * @param {string} sha
 * @param {string} path
 * @returns {Record<string, unknown>}
 */
function readJson(sha, path) {
  const raw =
    blob(sha, path) ??
    fail(`${path} is not present at the bank ref ${sha.slice(0, 8)}`);
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fail(
      `${path} at bank ${sha.slice(0, 8)} is not valid JSON: ${String(error)}`,
    );
  }
}

/**
 * @param {string} raw
 * @param {string} what
 * @returns {string[]}
 */
export function parseWorkspaceGlobs(raw, what = WORKSPACE_FILE) {
  const lines = raw.split('\n');
  const start = lines.findIndex((line) => /^packages:\s*$/.test(line));
  if (start === -1) return fail(`${what} has no "packages:" key`);

  /** @type {string[]} */
  const globs = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const item = line.match(/^\s+-\s+(.+?)\s*$/)?.[1];
    if (item === undefined) break;
    globs.push(item.replace(/^["']|["']$/g, ''));
  }

  if (globs.length === 0) return fail(`${what} lists no workspace globs`);
  return globs;
}

/**
 * @param {string} sha
 * @returns {string[]}
 */
function workspaceGlobs(sha) {
  const raw =
    blob(sha, WORKSPACE_FILE) ??
    fail(
      `${WORKSPACE_FILE} is not present at the bank ref ${sha.slice(0, 8)} — the bank's package set is derived from it`,
    );
  return parseWorkspaceGlobs(
    raw,
    `${WORKSPACE_FILE} at bank ${sha.slice(0, 8)}`,
  ).filter((glob) => !isExclusion(glob));
}

/**
 * @param {string} glob
 * @returns {RegExp}
 */
const globToRegExp = (glob) =>
  new RegExp(
    `^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}$`,
  );

/**
 * @typedef {object} BankPackage
 * @property {string} name
 * @property {string} path
 * @property {string[]} deps
 * @property {boolean} infra
 * @property {string} layer
 * @property {number} layerRank
 */

/**
 * @param {string} glob
 * @returns {string}
 */
const globDir = (glob) => glob.replace(/\/[^/]*\*.*$/, '');

/**
 * @param {string} glob
 * @returns {boolean}
 */
const isExclusion = (glob) => glob.startsWith('!');

/**
 * @param {string} sha
 * @returns {string[]}
 */
function treePaths(sha) {
  return git(['ls-tree', '-r', '--name-only', '-z', sha], {
    maxBuffer: 256 * 1024 * 1024,
  })
    .split('\0')
    .filter(Boolean);
}

/**
 * @param {string} sha
 * @param {string[]} exclude
 * @param {string[]} [tree]
 * @returns {Map<string, BankPackage>}
 */
function packageIndex(sha, exclude, tree = treePaths(sha)) {
  const globs = workspaceGlobs(sha);
  const matchers = globs.map(globToRegExp);
  const dirs = tree
    .filter((path) => path.endsWith('/package.json'))
    .map((path) => path.slice(0, -'/package.json'.length))
    .map((dir) => ({ dir, rank: matchers.findIndex((glob) => glob.test(dir)) }))
    .filter(({ rank }) => rank !== -1)
    .filter(({ dir }) => !exclude.some((prefix) => under(dir, prefix)));

  /** @type {Map<string, BankPackage>} */
  const index = new Map();
  for (const { dir, rank } of dirs) {
    const glob = at(globs, rank, 'workspace glob');
    const pkg = readJson(sha, `${dir}/package.json`);
    if (typeof pkg.name !== 'string' || pkg.name === '') continue;
    const deps = DEPENDENCY_FIELDS.flatMap((field) => {
      const value = pkg[field];
      return value && typeof value === 'object' ? Object.keys(value) : [];
    });
    const acme = /** @type {{ infra?: unknown } | undefined} */ (
      pkg.acme && typeof pkg.acme === 'object' ? pkg.acme : undefined
    );
    index.set(pkg.name, {
      name: pkg.name,
      path: dir,
      deps,
      infra: Array.isArray(acme?.infra) && acme.infra.length > 0,
      layer: globDir(glob),
      layerRank: rank,
    });
  }
  return index;
}

/**
 * @param {Map<string, BankPackage>} index
 * @param {string[]} names
 * @returns {Map<string, { pkg: BankPackage, reasons: Set<string> }>}
 */
function closureWithReasons(index, names) {
  /** @type {Map<string, { pkg: BankPackage, reasons: Set<string> }>} */
  const reached = new Map();
  for (const root of names) {
    const seen = new Set();
    const queue = [root];
    while (queue.length) {
      const name = /** @type {string} */ (queue.pop());
      if (seen.has(name)) continue;
      seen.add(name);
      const pkg = index.get(name);
      if (!pkg) continue;
      const entry = reached.get(name) ?? { pkg, reasons: new Set() };
      if (name !== root) entry.reasons.add(root);
      reached.set(name, entry);
      for (const dep of pkg.deps) if (index.has(dep)) queue.push(dep);
    }
  }
  return reached;
}

/**
 * @param {Map<string, BankPackage>} index
 * @param {string[]} names
 * @returns {BankPackage[]}
 */
const closure = (index, names) =>
  [...closureWithReasons(index, names).values()].map((entry) => entry.pkg);

/**
 * @typedef {object} Bundle
 * @property {string} name
 * @property {string} description
 * @property {boolean} alwaysIncluded
 * @property {string[]} paths
 */

/**
 * @param {string} sha
 * @returns {{ bundles: Bundle[], exclude: string[] }}
 */
function readBankPaths(sha) {
  const parsed = readJson(sha, PATHS_FILE);
  const list = (/** @type {string} */ field) => {
    const value = parsed[field];
    if (!Array.isArray(value))
      return fail(
        `${PATHS_FILE} at bank ${sha.slice(0, 8)}: "${field}" must be an array`,
      );
    return value;
  };

  return {
    bundles: list('bundles').map((entry) => ({
      name: String(entry.name),
      description:
        typeof entry.description === 'string' ? entry.description : '',
      alwaysIncluded: entry.alwaysIncluded === true,
      paths: Array.isArray(entry.paths) ? entry.paths.map(String) : [],
    })),
    exclude: list('exclude').map((entry) => String(entry.path)),
  };
}

/**
 * @typedef {object} OfferBundle
 * @property {string} name
 * @property {string} description
 * @property {boolean} alwaysIncluded
 */

/**
 * @typedef {object} OfferLayer
 * @property {string} layer
 * @property {BankPackage[]} packages
 */

/**
 * @typedef {object} Offer
 * @property {OfferLayer[]} layers
 * @property {OfferBundle[]} bundles
 */

/**
 * @param {string} sha
 * @returns {Offer}
 */
export function bankOffer(sha) {
  const { bundles, exclude } = readBankPaths(sha);
  const index = packageIndex(sha, exclude);

  /** @type {Map<string, { layer: string, rank: number, packages: BankPackage[] }>} */
  const layers = new Map();
  for (const pkg of index.values()) {
    const layer = layers.get(pkg.layer) ?? {
      layer: pkg.layer,
      rank: pkg.layerRank,
      packages: [],
    };
    layer.packages.push(pkg);
    layers.set(pkg.layer, layer);
  }

  return {
    layers: [...layers.values()]
      .sort((a, b) => a.rank - b.rank || a.layer.localeCompare(b.layer))
      .map(({ layer, packages }) => ({
        layer,
        packages: packages.sort((a, b) => a.name.localeCompare(b.name)),
      })),
    bundles: bundles.map(({ name, description, alwaysIncluded }) => ({
      name,
      description,
      alwaysIncluded,
    })),
  };
}

/**
 * @typedef {object} PulledPackage
 * @property {string} name
 * @property {string} path
 * @property {string} layer
 * @property {string[]} reasons
 */

/**
 * @typedef {object} Preview
 * @property {PulledPackage[]} pulled
 * @property {boolean} infra
 */

/**
 * @param {Offer} offer
 * @param {string[]} packages
 * @returns {Preview}
 */
export function closurePreview(offer, packages) {
  const index = new Map(
    offer.layers.flatMap(({ packages: members }) =>
      members.map((pkg) => [pkg.name, pkg]),
    ),
  );
  const selected = packages.filter((name) => index.has(name));
  const reached = closureWithReasons(index, selected);
  const chosen = new Set(selected);

  return {
    pulled: [...reached.values()]
      .filter(({ pkg }) => !chosen.has(pkg.name))
      .map(({ pkg, reasons }) => ({
        name: pkg.name,
        path: pkg.path,
        layer: pkg.layer,
        reasons: [...reasons].sort(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    infra: [...reached.values()].some(({ pkg }) => pkg.infra),
  };
}

/**
 * @param {Bundle[]} bundles
 * @param {string[]} selected
 * @param {boolean} infra
 * @returns {Bundle[]}
 */
function activeBundles(bundles, selected, infra) {
  const unknown = selected.filter(
    (name) => !bundles.some((bundle) => bundle.name === name),
  );
  if (unknown.length)
    return fail(
      `no such bundle${unknown.length === 1 ? '' : 's'} ${unknown.join(', ')} — the bank offers ${bundles.map((bundle) => bundle.name).join(', ')}`,
    );

  return bundles.filter(
    (bundle) =>
      bundle.alwaysIncluded ||
      selected.includes(bundle.name) ||
      (infra && bundle.name === 'infra'),
  );
}

/**
 * @typedef {object} Selection
 * @property {string[]} packages
 * @property {string[]} bundles
 * @property {string[]} omit
 */

/**
 * @typedef {object} UnmatchedPath
 * @property {string} bundle
 * @property {string} path
 */

/**
 * @typedef {object} Resolved
 * @property {string[]} include
 * @property {string[]} missing
 * @property {UnmatchedPath[]} unmatched
 * @property {string[]} warnings
 */

/**
 * @param {string} sha
 * @param {Selection} selection
 * @param {{ strict?: boolean }} [options]
 * @returns {Resolved}
 */
export function resolveInclude(sha, selection, { strict = true } = {}) {
  const { bundles, exclude } = readBankPaths(sha);
  const tree = treePaths(sha);
  const index = packageIndex(sha, exclude, tree);

  const missing = selection.packages.filter((name) => !index.has(name));
  if (missing.length && strict)
    fail(
      `${missing.length === 1 ? 'package' : 'packages'} ${missing.join(', ')} named in "packages" ${missing.length === 1 ? 'does' : 'do'} not exist at the bank ref ${sha.slice(0, 8)} — nothing has been written`,
    );

  const reached = closure(
    index,
    selection.packages.filter((name) => index.has(name)),
  );
  const infra = reached.some((pkg) => pkg.infra);
  const active = activeBundles(bundles, selection.bundles, infra);

  const unmatched = active.flatMap((bundle) =>
    bundle.paths
      .filter((prefix) => !tree.some((path) => under(path, prefix)))
      .map((prefix) => ({ bundle: bundle.name, path: prefix })),
  );
  if (unmatched.length && strict)
    fail(
      `${unmatched.length === 1 ? 'bundle path' : 'bundle paths'} ${describeUnmatched(unmatched)} ${unmatched.length === 1 ? 'matches' : 'match'} nothing at the bank ref ${sha.slice(0, 8)} — the bank has moved or removed content this selection subscribes to, so nothing has been written`,
    );

  const paths = new Set([
    ...reached.map((pkg) => pkg.path),
    ...active.flatMap((bundle) => bundle.paths),
  ]);

  /** @type {string[]} */
  const warnings = [];
  for (const entry of selection.omit) {
    const dropped = [...paths].filter((path) => under(path, entry));
    for (const path of dropped) paths.delete(path);
    warnings.push(
      dropped.length
        ? `"omit" drops ${dropped.join(', ')} from the closure — the resulting tree will not install unaided, so supply ${dropped.length === 1 ? 'it' : 'them'} yourself`
        : `"omit" entry ${entry} is not in the resolved closure, so it drops nothing`,
    );
  }

  return { include: [...paths].sort(), missing, unmatched, warnings };
}

/**
 * @param {UnmatchedPath[]} unmatched
 * @returns {string}
 */
export function describeUnmatched(unmatched) {
  return unmatched
    .map(({ bundle, path }) => `${path} (bundle "${bundle}")`)
    .join(', ');
}
