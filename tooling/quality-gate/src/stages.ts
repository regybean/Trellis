export interface Stage {
  readonly name: string;
  readonly command: readonly string[];
  readonly after?: readonly string[];
  readonly turbo?: boolean;
  readonly tolerate?: {
    readonly pattern: RegExp;
    readonly note: string;
  };
}

export interface StageOutcome {
  readonly code: number;
  readonly output: string;
}

export interface StageResult {
  readonly stage: Stage;
  readonly code: number;
  readonly output: string;
  readonly ms: number;
}

export function tolerated(stage: Stage, outcome: StageOutcome) {
  const tolerance = stage.tolerate;
  if (
    tolerance === undefined ||
    outcome.code === 0 ||
    !tolerance.pattern.test(outcome.output)
  ) {
    return outcome;
  }
  return { code: 0, output: `${outcome.output}${tolerance.note}\n` };
}

const REGISTRY_UNREACHABLE =
  /ENOTFOUND| EAI_AGAIN|ETIMEDOUT|ECONNREFUSED|ECONNRESET|socket hang up|getaddrinfo|request to .* failed|ERR_PNPM_META_FETCH_FAIL|ERR_PNPM_AUDIT|network/i;

export const QUALITY_GATE_STAGES: readonly Stage[] = [
  { name: 'build', command: ['pnpm', 'turbo', 'run', 'build'], turbo: true },
  {
    name: 'turbo',
    command: [
      'pnpm',
      'turbo',
      'run',
      'lint',
      'format',
      'typecheck',
      '--continue',
    ],
    after: ['build'],
    turbo: true,
  },
  { name: 'test', command: ['pnpm', 'test'], after: ['build'], turbo: true },
  { name: 'check:exports', command: ['pnpm', 'check:exports'] },
  { name: 'check:imports', command: ['pnpm', 'check:imports'] },
  { name: 'check:bank-paths', command: ['pnpm', 'check:bank-paths'] },
  { name: 'check:bank-tokens', command: ['pnpm', 'check:bank-tokens'] },
  { name: 'check:adrs', command: ['pnpm', 'check:adrs'] },
  { name: 'check:portable', command: ['pnpm', 'check:portable'] },
  { name: 'boundaries', command: ['pnpm', 'boundaries'] },
  { name: 'lint:ws', command: ['pnpm', 'lint:ws'] },
  { name: 'deps:lint', command: ['pnpm', 'deps:lint'] },
  { name: 'test:policy', command: ['pnpm', 'test:policy'] },
  { name: 'gitleaks', command: ['pnpm', 'gitleaks'] },
  {
    // `pnpm run audit`, not `pnpm audit`: the latter's exit code counts
    // allowlisted advisories, so one suppression would pin this stage red.
    name: 'audit',
    command: ['pnpm', 'run', 'audit'],
    tolerate: {
      pattern: REGISTRY_UNREACHABLE,
      note: '⚠️  pnpm audit could not reach the registry; skipping (CI enforces).',
    },
  },
];
