import type { Violations } from '@acme/workspace-graph';
import { collectViolations } from '@acme/workspace-graph';

import type { PackageIo } from './io';
import { validateInfra, validateProvisioning } from './infra';
import { acmeBlock, scriptNames } from './manifest';

export const TEST_CLASSES: readonly string[] = [
  'full-stack',
  'backend-library',
  'frontend-library',
  'app',
  'none',
];

export const LIBRARY_CLASSES: readonly string[] = [
  'full-stack',
  'backend-library',
  'frontend-library',
];

export const REQUIRED_SCRIPTS: Readonly<Record<string, readonly string[]>> = {
  'full-stack': [
    'test',
    'test:backend',
    'test:backend:watch',
    'test:frontend',
    'test:frontend:watch',
    'test:watch',
  ],
  'backend-library': ['test', 'test:backend', 'test:backend:watch'],
  'frontend-library': ['test', 'test:frontend', 'test:frontend:watch'],
  app: [],
  none: [],
};

export const TEST_LAYERS: readonly string[] = ['backend', 'frontend'];

const CLASS_LAYERS: Readonly<Record<string, readonly string[]>> = {
  'full-stack': ['backend', 'frontend'],
  'backend-library': ['backend'],
  'frontend-library': ['frontend'],
};

const TEST_FILE = /\.(test|spec)\.tsx?$/;

const BACKEND_SEGMENTS = [
  '/unit/',
  '/integration/api/',
  '/integration/service/',
];

const FRONTEND_SEGMENTS = [
  '/unit/',
  '/integration/hooks/',
  '/integration/components/',
];

const MOCK_CALLS = ['vi.mock(', 'vi.spyOn(', 'vi.fn('];

const FRONTEND_SEAM_MOCKS = [
  {
    re: /vi\.mock\(\s*['"][^'"]*trpc\/react['"]/,
    why: 'mocks the tRPC client you own — use trpcMsw + setupServer (MSW)',
  },
  {
    re: /vi\.mock\(\s*['"]\.\.?\/[^'"]*hooks[^'"]*['"]/,
    why: "mocks a feature's own hook — the hook is the contract; drive it through MSW",
  },
  {
    re: /vi\.mock\(\s*['"]react-toastify['"]/,
    why: 'mocks react-toastify — assert toasts via a real <ToastContainer /> in the DOM',
  },
];

export const TEST_POLICY_HELP =
  'See docs/TESTING.md → "Package test policy" for the contract.';

export interface TestGap {
  readonly name: string;
  readonly testClass: string;
  readonly reason: string;
}

export interface DeclaredPolicy {
  readonly testClass: string;
  readonly trackedGap: boolean;
}

export interface ManifestVerdict {
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
  readonly policy?: DeclaredPolicy;
  readonly gap?: TestGap;
}

export function isCollectible(rel: string): boolean {
  if (rel.startsWith('src/tests/backend/')) return rel.endsWith('.test.ts');
  if (rel.startsWith('src/tests/frontend/')) {
    return rel.endsWith('.test.ts') || rel.endsWith('.test.tsx');
  }
  return false;
}

export const isRuntimeLayer = (rel: string) => rel.startsWith('packages/');

const show = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value);

export function validateTestManifest(
  name: string,
  acme: Readonly<Record<string, unknown>> | undefined,
  scripts: readonly string[],
): ManifestVerdict {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (acme === undefined || typeof acme.testClass !== 'string') {
    return {
      errors: [
        `${name}: missing "acme.testClass" in package.json (one of: ${TEST_CLASSES.join(', ')})`,
      ],
      warnings,
    };
  }

  const { testClass, testStatus, reason } = acme;

  if (!TEST_CLASSES.includes(testClass)) {
    return {
      errors: [
        `${name}: invalid "acme.testClass" \`${testClass}\` (one of: ${TEST_CLASSES.join(', ')})`,
      ],
      warnings,
    };
  }

  const isLibrary = LIBRARY_CLASSES.includes(testClass);

  if (testStatus !== undefined) {
    if (testStatus !== 'todo') {
      errors.push(
        `${name}: invalid "acme.testStatus" \`${show(testStatus)}\` (only "todo" is allowed)`,
      );
    } else if (!isLibrary) {
      errors.push(
        `${name}: "acme.testStatus: todo" is only valid on library classes, not \`${testClass}\``,
      );
    }
  }

  const trackedGap = testStatus === 'todo';
  const needsReason = trackedGap || testClass === 'app' || testClass === 'none';
  if (needsReason && typeof reason !== 'string') {
    errors.push(
      `${name}: "acme.reason" is required when testClass is app/none or testStatus is todo`,
    );
  }

  const missing = (REQUIRED_SCRIPTS[testClass] ?? []).filter(
    (script) => !scripts.includes(script),
  );

  let gap: TestGap | undefined;
  if (isLibrary) {
    if (trackedGap) {
      gap = {
        name,
        testClass,
        reason: typeof reason === 'string' ? reason : '',
      };
      if (missing.length === 0) {
        warnings.push(
          `${name}: marked "testStatus: todo" but already exposes all ${testClass} scripts — drop the todo`,
        );
      }
    } else if (missing.length > 0) {
      errors.push(
        `${name}: ${testClass} package is missing scripts: ${missing.join(', ')} (add them, or mark "acme.testStatus: todo" with a reason)`,
      );
    }
  }

  return { errors, warnings, policy: { testClass, trackedGap }, gap };
}

export function validateTestLayout(
  name: string,
  testClass: string,
  files: readonly string[],
): string[] {
  const errors: string[] = [];

  for (const rel of files.filter((file) => TEST_FILE.test(file))) {
    const layer = TEST_LAYERS.find((candidate) =>
      rel.startsWith(`src/tests/${candidate}/`),
    );
    if (!layer) {
      errors.push(
        `${name}: test outside the layout: ${rel} — every test lives under src/tests/backend/ or src/tests/frontend/, layer segment included`,
      );
    } else if (!isCollectible(rel)) {
      errors.push(
        `${name}: test the ${layer} project never collects: ${rel} — its glob is src/tests/${layer}/**/*.test.${layer === 'backend' ? 'ts' : '{ts,tsx}'}, so this file runs nowhere`,
      );
    }
  }

  const classLayers = CLASS_LAYERS[testClass];
  for (const dir of layerDirs(files)) {
    if (!TEST_LAYERS.includes(dir)) {
      errors.push(
        `${name}: unknown test layer src/tests/${dir}/ — the layer segment is ${TEST_LAYERS.join(' or ')}`,
      );
    } else if (classLayers && !classLayers.includes(dir)) {
      errors.push(
        `${name}: ${testClass} package carries src/tests/${dir}/ — a ${testClass} has ${classLayers.map((layer) => `src/tests/${layer}/`).join(' + ')} only (move the tests, or change "acme.testClass")`,
      );
    }
  }

  return errors;
}

function layerDirs(files: readonly string[]): string[] {
  const dirs = new Set<string>();
  for (const file of files) {
    const match = /^src\/tests\/([^/]+)\//.exec(file);
    if (match?.[1]) dirs.add(match[1]);
  }
  return [...dirs].sort();
}

export function validateTestTaxonomy(
  name: string,
  files: readonly string[],
): string[] {
  const errors: string[] = [];

  const backend = files.filter(
    (file) =>
      file.startsWith('src/tests/') &&
      file.endsWith('.test.ts') &&
      !file.includes('/frontend/'),
  );
  for (const rel of backend) {
    if (!BACKEND_SEGMENTS.some((segment) => rel.includes(segment))) {
      errors.push(
        `${name}: backend test outside the taxonomy: ${rel} — move under unit/, integration/api/, or integration/service/`,
      );
    }
  }

  const frontend = files.filter(
    (file) => file.startsWith('src/tests/') && file.endsWith('.test.tsx'),
  );
  for (const rel of frontend) {
    if (!FRONTEND_SEGMENTS.some((segment) => rel.includes(segment))) {
      errors.push(
        `${name}: frontend test outside the taxonomy: ${rel} — move under unit/, integration/hooks/, or integration/components/`,
      );
    }
  }

  return errors;
}

export interface SourceFile {
  readonly rel: string;
  readonly text: string;
}

export function unitTestPaths(files: readonly string[]): string[] {
  const dirs = [
    'src/tests/unit/',
    'src/tests/backend/unit/',
    'src/tests/frontend/unit/',
  ];
  return files.filter(
    (file) =>
      dirs.some((dir) => file.startsWith(dir)) &&
      (file.endsWith('.test.ts') || file.endsWith('.test.tsx')),
  );
}

export function frontendSourcePaths(files: readonly string[]): string[] {
  return files.filter(
    (file) =>
      file.startsWith('src/tests/frontend/') &&
      (file.endsWith('.ts') || file.endsWith('.tsx')),
  );
}

export function validateUnitPurity(
  name: string,
  files: readonly SourceFile[],
): string[] {
  const errors: string[] = [];
  for (const { rel, text } of files) {
    const found = MOCK_CALLS.find((pattern) => text.includes(pattern));
    if (found) {
      errors.push(
        `${name}: unit test uses mock/spy (${found}) — move to integration/: ${rel}`,
      );
    }
  }
  return errors;
}

export function validateFrontendSeamMocks(
  rel: string,
  files: readonly SourceFile[],
): string[] {
  const errors: string[] = [];
  for (const file of files) {
    for (const { re, why } of FRONTEND_SEAM_MOCKS) {
      if (re.test(file.text)) {
        errors.push(`${rel}: frontend test ${why}: ${file.rel}`);
      }
    }
  }
  return errors;
}

export function testClassContradictions(
  name: string,
  testClass: string,
  files: readonly string[],
): string[] {
  if (testClass !== 'none') return [];
  const warnings: string[] = [];
  if (files.some((file) => file.startsWith('src/') && file.endsWith('.tsx'))) {
    warnings.push(
      `${name}: testClass "none" but ships .tsx (UI) under src — reconsider as frontend-library/full-stack`,
    );
  }
  if (files.includes('src/api/')) {
    warnings.push(
      `${name}: testClass "none" but ships src/api (router) — reconsider as backend-library/full-stack`,
    );
  }
  return warnings;
}

export interface TestPolicyResult {
  readonly violations: Violations;
  readonly gaps: readonly TestGap[];
}

export function checkTestPolicy(
  io: PackageIo,
  profiles?: readonly string[],
): TestPolicyResult {
  const violations = collectViolations();
  const gaps: TestGap[] = [];

  for (const pkg of io.packages()) {
    const acme = acmeBlock(pkg.manifest);
    const verdict = validateTestManifest(
      pkg.name,
      acme,
      scriptNames(pkg.manifest),
    );

    for (const error of verdict.errors) violations.error(error);
    for (const warning of verdict.warnings) violations.warn(warning);
    if (verdict.gap) gaps.push(verdict.gap);

    if (profiles) {
      for (const error of validateInfra(pkg.name, acme, profiles)) {
        violations.error(error);
      }
      for (const error of validateProvisioning(
        pkg.name,
        acme,
        profiles,
        scriptNames(pkg.manifest),
        io.files(pkg),
      )) {
        violations.error(error);
      }
    }

    if (!verdict.policy) continue;
    const { testClass, trackedGap } = verdict.policy;
    const files = io.files(pkg);

    if (!trackedGap) {
      for (const error of validateTestLayout(pkg.name, testClass, files)) {
        violations.error(error);
      }
    }

    for (const warning of testClassContradictions(pkg.name, testClass, files)) {
      violations.warn(warning);
    }

    if (!isRuntimeLayer(pkg.rel)) continue;

    for (const error of validateTestTaxonomy(pkg.name, files)) {
      violations.error(error);
    }

    const read = (rel: string) => ({ rel, text: io.read(pkg, rel) });

    for (const error of validateUnitPurity(
      pkg.name,
      unitTestPaths(files).map(read),
    )) {
      violations.error(error);
    }

    for (const error of validateFrontendSeamMocks(
      pkg.rel,
      frontendSourcePaths(files).map(read),
    )) {
      violations.error(error);
    }
  }

  return { violations, gaps };
}
