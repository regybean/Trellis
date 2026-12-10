import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const COMPOSE_FILE = 'deploy/compose.yaml';

export function composeProfiles(raw: string): string[] {
  const profiles = new Set<string>();
  const lines = raw.split('\n');

  for (const [index, line] of lines.entries()) {
    if (!/^\s*profiles:\s*$/.test(line)) continue;
    for (const item of lines.slice(index + 1)) {
      if (/^\s*(#.*)?$/.test(item)) continue;
      const entry = /^\s+-\s+(.+)$/.exec(item);
      if (!entry?.[1]) break;
      profiles.add(entry[1].trim().replace(/^["']|["']$/g, ''));
    }
  }

  return [...profiles].sort();
}

export function composeProfilesAt(root: string): string[] | undefined {
  const file = path.join(root, COMPOSE_FILE);
  return existsSync(file)
    ? composeProfiles(readFileSync(file, 'utf8'))
    : undefined;
}

export function validateInfra(
  name: string,
  acme: Readonly<Record<string, unknown>> | undefined,
  profiles: readonly string[],
): string[] {
  const infra = acme?.infra;
  if (infra === undefined) return [];

  if (!Array.isArray(infra)) {
    return [
      `${name}: "acme.infra" must be an array of ${COMPOSE_FILE} profile names`,
    ];
  }

  const errors: string[] = [];
  for (const entry of infra) {
    if (typeof entry !== 'string') {
      errors.push(
        `${name}: "acme.infra" entry \`${JSON.stringify(entry)}\` is not a profile name`,
      );
    } else if (!profiles.includes(entry)) {
      errors.push(
        `${name}: "acme.infra" names \`${entry}\`, which is not a profile in ${COMPOSE_FILE} (one of: ${profiles.join(', ')}) — a profile that matches no service starts nothing`,
      );
    }
  }
  return errors;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const withoutDot = (rel: string) => rel.replace(/^\.\//, '');

export function validateProvisioning(
  name: string,
  acme: Readonly<Record<string, unknown>> | undefined,
  profiles: readonly string[],
  scripts: readonly string[],
  files: readonly string[],
): string[] {
  const errors: string[] = [];

  const module = acme?.provisioning;
  if (module !== undefined) {
    if (typeof module !== 'string') {
      errors.push(
        `${name}: "acme.provisioning" must be a path to a module exporting PROVISIONING`,
      );
    } else if (!files.includes(withoutDot(module))) {
      errors.push(
        `${name}: "acme.provisioning" names \`${module}\`, which is not a file in the package — discovery would fail on it`,
      );
    }
  }

  const seeds = acme?.seeds;
  if (seeds === undefined) return errors;
  if (!isRecord(seeds)) {
    errors.push(
      `${name}: "acme.seeds" must map a ${COMPOSE_FILE} profile name to a script this package declares`,
    );
    return errors;
  }

  for (const [profile, script] of Object.entries(seeds)) {
    if (!profiles.includes(profile)) {
      errors.push(
        `${name}: "acme.seeds" names \`${profile}\`, which is not a profile in ${COMPOSE_FILE} (one of: ${profiles.join(', ')}) — a seed for a profile nothing declares never runs`,
      );
    }
    if (typeof script !== 'string') {
      errors.push(
        `${name}: "acme.seeds.${profile}" is not the name of a script`,
      );
    } else if (!scripts.includes(script)) {
      errors.push(
        `${name}: "acme.seeds.${profile}" names the script \`${script}\`, which this package does not declare`,
      );
    }
  }

  return errors;
}
