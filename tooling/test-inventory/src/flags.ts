import { parseArgs } from 'node:util';

import type { Filters } from './render';

export const USAGE =
  'Usage: pnpm test:inventory [package|app ...] [--layer <names>] [--kind <names>] [--out <path>]';

export interface InventoryArgs {
  readonly targets: string[];
  readonly filters: Filters;
  readonly out?: string;
}

export type ParsedArgs =
  | { readonly ok: true; readonly args: InventoryArgs }
  | { readonly ok: false; readonly message: string };

function selection(values: string[] | undefined) {
  const names = (values ?? []).flatMap((value) => value.split(','));
  return names.length === 0 ? undefined : new Set(names);
}

export function parseArguments(argv: readonly string[]): ParsedArgs {
  // `pnpm test:inventory <app> -- --kind unit` forwards the separator too, and
  // parseArgs reads a bare `--` as "everything after this is positional" —
  // which would turn the flags into targets. No target and no flag value is
  // ever `--`, so drop every one of them.
  const args = argv.filter((arg) => arg !== '--');
  try {
    const { values, positionals } = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        layer: { type: 'string', multiple: true },
        kind: { type: 'string', multiple: true },
        out: { type: 'string' },
      },
    });
    return {
      ok: true,
      args: {
        targets: positionals,
        filters: {
          layer: selection(values.layer),
          kind: selection(values.kind),
        },
        out: values.out,
      },
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
