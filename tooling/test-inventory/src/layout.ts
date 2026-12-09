import type { TestLayer } from '@acme/test-utils/vitest';
import { TEST_INCLUDE, TEST_LAYERS } from '@acme/test-utils/vitest';

export type { TestLayer };
export { TEST_LAYERS };

function literalPrefix(glob: string) {
  const segments = glob.split('/');
  const wildcard = segments.findIndex((segment) => segment.includes('*'));
  return wildcard === -1 ? segments : segments.slice(0, wildcard);
}

export function testsDir(include: Record<TestLayer, string>) {
  const roots = TEST_LAYERS.map((layer) => {
    const prefix = literalPrefix(include[layer]);
    if (prefix.at(-1) !== layer) {
      throw new Error(
        `the ${layer} include glob (${include[layer]}) is not under a "${layer}" directory`,
      );
    }
    return prefix.slice(0, -1).join('/');
  });
  const root = roots[0];
  if (root === undefined || roots.some((other) => other !== root)) {
    throw new Error(
      `the include globs do not share one test directory: ${roots.join(', ')}`,
    );
  }
  return root;
}

export const TESTS_DIR = testsDir(TEST_INCLUDE);

export function configOf(layer: TestLayer) {
  return `vitest.config.${layer}.ts`;
}
