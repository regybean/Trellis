import { posix } from 'node:path';

import type { Violations } from '@acme/workspace-graph';
import { collectViolations } from '@acme/workspace-graph';

import type { RepoIo } from './io';

const ADR_SEGMENT = 'docs/adr/';

export const ADRS_HELP =
  'The placement and status rules are in docs/agents/domain.md.';

export const GLOSSARY_MAP = 'GLOSSARY-MAP.md';

const ADR_FILENAME = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

const TEXT_EXTENSIONS = new Set([
  'bash',
  'cjs',
  'css',
  'cts',
  'hbs',
  'js',
  'json',
  'jsonc',
  'jsx',
  'md',
  'mdx',
  'mermaid',
  'mjs',
  'mts',
  'patch',
  'sh',
  'toml',
  'ts',
  'tsx',
  'txt',
  'yaml',
  'yml',
  'zsh',
]);

export interface AdrDirectory {
  readonly dir: string;
  readonly owner: string;
  readonly files: readonly string[];
}

export interface RuleResult {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

export function adrDirectories(files: readonly string[]): AdrDirectory[] {
  const dirs = new Map<string, { owner: string; files: string[] }>();

  for (const file of files) {
    const at = file.indexOf(ADR_SEGMENT);
    if (at === -1) continue;
    if (at !== 0 && file[at - 1] !== '/') continue;
    const dir = file.slice(0, at + ADR_SEGMENT.length - 1);
    const entry = dirs.get(dir) ?? {
      owner: file.slice(0, Math.max(at - 1, 0)),
      files: [],
    };
    entry.files.push(file.slice(at + ADR_SEGMENT.length));
    dirs.set(dir, entry);
  }

  return [...dirs]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([dir, { owner, files: names }]) => ({
      dir,
      owner,
      files: [...names].sort(),
    }));
}

export function validateNumbering(
  dir: string,
  files: readonly string[],
): RuleResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byNumber = new Map<number, string[]>();

  for (const name of [...files].sort()) {
    const match = ADR_FILENAME.exec(name);
    if (!match?.[1]) {
      errors.push(
        `${dir}/${name}: not named \`NNNN-kebab-slug.md\`, so it carries no number. ` +
          `Rename it, or move it out of the ADR directory.`,
      );
      continue;
    }
    const number = Number(match[1]);
    byNumber.set(number, [...(byNumber.get(number) ?? []), name]);
  }

  for (const [number, names] of [...byNumber].sort((a, b) => a[0] - b[0])) {
    if (names.length > 1) {
      errors.push(
        `${dir}/ has ${names.length} ADRs numbered ${String(number).padStart(4, '0')}: ` +
          `${names.join(', ')}. Numbers are unique per directory — renumber all but one ` +
          `to the next free number in this directory.`,
      );
    }
  }

  const present = [...byNumber.keys()].sort((a, b) => a - b);
  const highest = present.at(-1);
  if (highest === undefined) return { errors, warnings };

  const gaps: string[] = [];
  for (let number = 1; number < highest; number += 1) {
    if (!byNumber.has(number)) gaps.push(String(number).padStart(4, '0'));
  }
  if (gaps.length > 0) {
    warnings.push(
      `${dir}/ skips ${gaps.join(', ')} — expected if those ADRs were deleted; ` +
        `don't renumber to close a gap.`,
    );
  }

  return { errors, warnings };
}

const STATUS_LINE = /^\*\*Status:\*\*\s*(.+)$/;

export function statusValue(raw: string): string {
  const [beforeNote = ''] = raw.split(' — ');
  const [value = ''] = beforeNote.split(' (');
  return value
    .replace(/[.,;]$/, '')
    .trim()
    .toLowerCase();
}

export function validateStatus(
  path: string,
  text: string,
  resolves: (amendingPath: string) => boolean,
): string[] {
  const lines = text.split('\n');
  const first = lines.findIndex(
    (line, index) => index > 0 && line.trim() !== '',
  );
  const line = first === -1 ? undefined : lines[first];
  const raw = line ? (STATUS_LINE.exec(line)?.[1]?.trim() ?? '') : '';

  if (!raw) {
    return [
      `${path}: no \`**Status:**\` line under the title. Add one directly below the ` +
        `\`# \` heading, reading \`**Status:** accepted\` or \`**Status:** amended by <path>\`.`,
    ];
  }

  const value = statusValue(raw);

  if (value.startsWith('superseded by')) {
    return [
      `${path}: status is \`superseded by\`, which the vocabulary does not allow. ` +
        `A superseded ADR is deleted, not kept — so either delete this file, or, if ` +
        `only part of the decision changed, edit it in place and set ` +
        `\`amended by <path-to-the-amending-adr>\`.`,
    ];
  }

  if (value === 'accepted') return [];

  const amended = /^amended by\s+(\S+)$/.exec(value);
  if (!amended?.[1]) {
    return [
      `${path}: status \`${raw}\` is not in the vocabulary. It must read ` +
        `\`accepted\` or \`amended by <path>\`, either optionally followed by ` +
        `\` — <note>\` or a parenthetical.`,
    ];
  }

  if (!resolves(amended[1])) {
    return [
      `${path}: status names \`${amended[1]}\` as the amending ADR, but that path ` +
        `does not resolve from ${posix.dirname(path)}/.`,
    ];
  }

  return [];
}

const MARKDOWN_LINK = /\]\(\s*([^)\s]+)/g;

const BARE_ADR_PATH =
  /(?<![\w.@/-])(?:\.{1,2}\/)*(?:[\w.@-]+\/)*docs\/adr\/\d{4}-[\w-]+(?:\.[\w-]+)*\.md/g;

const isAdrTarget = (target: string) =>
  /(^|\/)adr\/$/.test(target) || /(^|\/)\d{4}-[\w.-]*\.md$/.test(target);

export function carriesCitations(file: string): boolean {
  const extension = file.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXTENSIONS.has(extension);
}

export interface AdrCitation {
  readonly path: string;
  readonly index: number;
  readonly bare: boolean;
}

export function adrCitations(text: string): AdrCitation[] {
  const links = [...text.matchAll(MARKDOWN_LINK)].flatMap((match) => {
    const [path = ''] = (match[1] ?? '').split('#');
    if (!path || /^[a-z][a-z0-9+.-]*:/i.test(path)) return [];
    if (!isAdrTarget(path)) return [];
    return [{ path, index: match.index, bare: false }];
  });

  const bare = [...text.matchAll(BARE_ADR_PATH)].map((match) => ({
    path: match[0],
    index: match.index,
    bare: true,
  }));

  return [...links, ...bare];
}

export function validateCitations(
  file: string,
  text: string,
  exists: (rel: string) => boolean,
): string[] {
  const errors: string[] = [];
  const from = posix.dirname(file);
  const isTemplate = file.endsWith('.hbs');
  const reported = new Set<string>();

  const dead = (target: string, rootRelativeToo: boolean) => {
    if (exists(posix.join(from, target))) return false;
    if (isTemplate && exists(target.replace(/^(\.\.\/)+/, ''))) return false;
    return !(rootRelativeToo && exists(target));
  };

  for (const { path, bare } of adrCitations(text)) {
    if (!dead(path, bare) || reported.has(path)) continue;
    reported.add(path);
    const how = bare ? 'reference to' : 'link to';
    errors.push(`${file}: ${how} \`${path}\` resolves to no file.`);
  }

  return errors;
}

export function validateMapRows(
  directories: readonly AdrDirectory[],
  mapText: string,
): string[] {
  const errors: string[] = [];
  for (const { dir, owner } of directories) {
    if (!owner) continue;
    if (mapText.includes(`${dir}/`)) continue;
    errors.push(
      `${owner}/ owns ADRs in ${dir}/ but ${GLOSSARY_MAP} has no row linking them. ` +
        `Add the row — a \`GLOSSARY.md\` is not required, an ADR directory alone is enough.`,
    );
  }
  return errors;
}

export interface AdrResult {
  readonly violations: Violations;
  readonly directories: readonly AdrDirectory[];
  readonly total: number;
}

export function checkAdrs(io: RepoIo): AdrResult {
  const tracked = io.tracked();
  const directories = adrDirectories(tracked);
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const { dir, files } of directories) {
    const numbering = validateNumbering(dir, files);
    errors.push(...numbering.errors);
    warnings.push(...numbering.warnings);

    for (const name of files) {
      if (!ADR_FILENAME.test(name)) continue;
      const path = `${dir}/${name}`;
      errors.push(
        ...validateStatus(path, io.read(path), (amendingPath) =>
          io.exists(posix.join(dir, amendingPath)),
        ),
      );
    }
  }

  for (const file of tracked) {
    if (!carriesCitations(file)) continue;
    if (io.isSymlink(file)) continue;
    errors.push(
      ...validateCitations(file, io.read(file), (rel) => io.exists(rel)),
    );
  }

  if (io.exists(GLOSSARY_MAP)) {
    errors.push(...validateMapRows(directories, io.read(GLOSSARY_MAP)));
  }

  const violations = collectViolations();
  for (const warning of [...warnings].sort()) violations.warn(warning);
  for (const error of [...errors].sort()) violations.error(error);

  return {
    violations,
    directories,
    total: directories.reduce((sum, { files }) => sum + files.length, 0),
  };
}
