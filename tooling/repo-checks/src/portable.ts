import { posix } from 'node:path';

import type { Violations } from '@acme/workspace-graph';
import { collectViolations } from '@acme/workspace-graph';

import type { RepoIo } from './io';
import { adrCitations, carriesCitations } from './adrs';

export const PORTABLE_HELP =
  'A distributed file cites ADRs by path, only its own package’s, and names no issue number.';

export const ROOT_ADR_DIR = 'docs/adr/';

const APPS_DIR = 'apps/';

export const NOT_DISTRIBUTED = new Set([
  'bank.paths.json',
  'README.md',
  'GLOSSARY-MAP.md',
  'docs/README.md',
  'docs/getting-started.md',
  'docs/whats-included.md',
]);

export const NEVER_OFFERED: ReadonlyMap<string, string> = new Map<
  string,
  string
>();

export function isNeverOffered(
  file: string,
  declared: ReadonlyMap<string, string>,
): boolean {
  for (const prefix of declared.keys()) {
    if (file.startsWith(`${prefix}/`)) return true;
  }
  return false;
}

export function validateDeclarations(
  declared: ReadonlyMap<string, string>,
  tracked: readonly string[],
): string[] {
  const errors: string[] = [];

  for (const [prefix, reason] of declared) {
    if (reason.trim() === '') {
      errors.push(
        `NEVER_OFFERED: \`${prefix}\` is declared with no reason. Write why the ` +
          'directory was never on offer, so the exemption is reviewable as content ' +
          'rather than taken on faith as a prefix.',
      );
    }
    if (!tracked.some((file) => file.startsWith(`${prefix}/`))) {
      errors.push(
        `NEVER_OFFERED: \`${prefix}\` matches no tracked directory. Delete the ` +
          'entry or fix the path — an exemption over nothing silences nothing and ' +
          'reads as though it still does.',
      );
    }
  }

  return errors;
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let at = text.indexOf('\n'); at !== -1 && at < index; ) {
    line += 1;
    at = text.indexOf('\n', at + 1);
  }
  return line;
}

const site = (file: string, text: string, index: number) =>
  `${file}:${lineAt(text, index)}`;

const BARE_ADR_NUMBER =
  /\bADRs?[ \t-]*(?:\n[ \t]*(?:(?:\*|\/\/|#)[ \t]*)?)?#?(\d{4})\b/gi;

const PATH_WINDOW = 240;

const qualifyingPath = (number: string) =>
  new RegExp(`(?<![\\w-])${number}-[\\w.-]*\\.md`);

const NAMES_A_PACKAGE = /@[\w-]+\/([\w.-]+)`?[ \t\n]*$/;

const SCOPE_WINDOW = 60;

export function validateAdrNumbers(file: string, text: string): string[] {
  const errors: string[] = [];

  for (const match of text.matchAll(BARE_ADR_NUMBER)) {
    const number = match[1] ?? '';
    const window = text.slice(
      Math.max(0, match.index - PATH_WINDOW),
      match.index + PATH_WINDOW,
    );
    const named = NAMES_A_PACKAGE.exec(
      text.slice(Math.max(0, match.index - SCOPE_WINDOW), match.index),
    )?.[1];
    const qualifies =
      named === undefined
        ? qualifyingPath(number)
        : new RegExp(`(?<![\\w-])${named}/docs/adr/${number}-`);
    if (qualifies.test(window)) continue;

    errors.push(
      `${site(file, text, match.index)}: \`${match[0].trim()}\` cites an ADR by number alone. ` +
        `Write the path — \`docs/adr/${number}-<slug>.md\` — so the citation says which ` +
        `directory's ${number} it means and survives a renumber.`,
    );
  }

  return errors;
}

const ADR_FILE = /(?:^|\/)docs\/adr\/\d{4}-[\w.-]+\.md$/;

export function owningPackage(
  path: string,
  packages: readonly string[],
): string {
  let owner = '';
  for (const dir of packages) {
    if (dir.length <= owner.length) continue;
    if (path === dir || path.startsWith(`${dir}/`)) owner = dir;
  }
  return owner;
}

export function validateAdrScope(
  file: string,
  text: string,
  packages: readonly string[],
  exists: (rel: string) => boolean,
): string[] {
  const from = posix.dirname(file);
  const owner = owningPackage(file, packages);
  const errors: string[] = [];
  const reported = new Set<string>();

  for (const { path, index, bare } of adrCitations(text)) {
    if (!ADR_FILE.test(path) || reported.has(path)) continue;

    const relative = posix.normalize(posix.join(from, path));
    const target = exists(relative)
      ? relative
      : bare && exists(path)
        ? path
        : undefined;
    if (target === undefined) continue;

    const inApp = target.startsWith(APPS_DIR);
    const cited = inApp ? APPS_DIR : owningPackage(target, packages);
    if (cited === owner) continue;

    reported.add(path);
    errors.push(
      `${site(file, text, index)}: cites \`${target}\`, ` +
        (inApp
          ? `an app-layer ADR. ${APPS_DIR} is consumer identity and travels with ` +
            'nothing — carry the constraint in the prose instead.'
          : cited === ''
            ? 'a root ADR. Root decisions do not travel with a package — carry the ' +
              'constraint in the prose instead, or move the decision into this package.'
            : `an ADR owned by ${cited}/. A package cites only its own decisions — ` +
              'carry the constraint in the prose instead.'),
    );
  }

  return errors;
}

const ISSUE_NUMBER = /(?<![\w#])#(\d{1,5})(?![\w-])/g;

export function validateIssueRefs(file: string, text: string): string[] {
  const errors: string[] = [];

  for (const match of text.matchAll(ISSUE_NUMBER)) {
    errors.push(
      `${site(file, text, match.index)}: references issue \`${match[0]}\`, which resolves ` +
        `to an unrelated issue in any other repo. Delete the number and keep the reason — ` +
        `promoting it into the comment first, if the issue is the only place it is written down.`,
    );
  }

  return errors;
}

const appPattern = (token: string) => {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<!\\w)${escaped}(?!\\w)`, 'g');
};

function exemptSpans(
  text: string,
  scopes: ReadonlySet<string>,
): [number, number][] {
  const spans: [number, number][] = [];

  for (const match of text.matchAll(/@([\w.-]+)\/[\w.-]+/g)) {
    if (scopes.has((match[1] ?? '').toLowerCase())) continue;
    spans.push([match.index, match.index + match[0].length]);
  }

  for (const match of text.matchAll(/\$\{[A-Za-z_]\w*:?[-=]([^}]*)\}/g)) {
    const end = match.index + match[0].length - 1;
    spans.push([end - (match[1] ?? '').length, end]);
  }

  return spans;
}

const ABOUT_THE_OFFER = 'docs/bank.md';

function isRootDoc(file: string, packages: readonly string[]): boolean {
  if (!file.endsWith('.md') || file === ABOUT_THE_OFFER) return false;
  return owningPackage(file, packages) === '';
}

export function validateRootAdrApps(
  file: string,
  text: string,
  apps: readonly string[],
  scopes: ReadonlySet<string> = new Set(),
): string[] {
  const errors: string[] = [];
  const spans = exemptSpans(text, scopes);
  const hits = new Map<string, number>();

  for (const token of apps) {
    const match = [...text.matchAll(appPattern(token))].find(
      (hit) => !spans.some(([from, to]) => hit.index >= from && hit.index < to),
    );
    if (match) hits.set(token, match.index);
  }

  for (const [token, index] of hits) {
    const subsumed = [...hits.keys()].some(
      (other) => other !== token && other.includes(token),
    );
    if (subsumed) continue;
    errors.push(
      `${site(file, text, index)}: a distributed document names \`${token}\`. ` +
        `A decision that has to name an app is an app-layer decision — file it under ` +
        `${APPS_DIR}, which the bank never distributes.`,
    );
  }

  return errors;
}

export interface PortableResult {
  readonly violations: Violations;
  readonly scanned: number;
}

function appTokens(tracked: readonly string[], io: RepoIo): string[] {
  const tokens = new Set<string>();

  for (const file of tracked) {
    const dir = /^apps\/([\w.-]+)\/package\.json$/.exec(file)?.[1];
    if (dir === undefined) continue;
    tokens.add(dir);
    const name = /"name"\s*:\s*"([^"]+)"/.exec(io.read(file))?.[1];
    if (name !== undefined) tokens.add(name);
  }

  return [...tokens].sort();
}

function workspaceScopes(tracked: readonly string[], io: RepoIo): Set<string> {
  const scopes = new Set<string>();

  for (const file of tracked) {
    if (!file.endsWith('package.json')) continue;
    const scope = /"name"\s*:\s*"@([\w.-]+)\//.exec(io.read(file))?.[1];
    if (scope !== undefined) scopes.add(scope.toLowerCase());
  }

  return scopes;
}

export function checkPortable(
  io: RepoIo,
  declared: ReadonlyMap<string, string> = NEVER_OFFERED,
): PortableResult {
  const tracked = io.tracked();
  const packages = tracked
    .filter((file) => file.endsWith('/package.json'))
    .map((file) => posix.dirname(file));
  const apps = appTokens(tracked, io);
  const scopes = workspaceScopes(tracked, io);
  const errors: string[] = [...validateDeclarations(declared, tracked)];
  let scanned = 0;

  for (const file of tracked) {
    if (!carriesCitations(file) || file.startsWith(APPS_DIR)) continue;
    if (NOT_DISTRIBUTED.has(file)) continue;
    if (io.isSymlink(file)) continue;

    const text = io.read(file);
    scanned += 1;

    errors.push(...validateAdrNumbers(file, text));
    errors.push(
      ...validateAdrScope(file, text, packages, (rel) => io.exists(rel)),
    );
    if (!isNeverOffered(file, declared)) {
      errors.push(...validateIssueRefs(file, text));
    }
    if (isRootDoc(file, packages)) {
      errors.push(...validateRootAdrApps(file, text, apps, scopes));
    }
  }

  const violations = collectViolations();
  for (const error of [...errors].sort()) violations.error(error);

  return { violations, scanned };
}
