// See ../docs/adr/0001-test-infra-owned-by-infra-package.md

/* eslint-disable no-restricted-syntax */

import 'vitest';

import type { TestProject } from 'vitest/node';

import type { InfraDescriptor } from './infra';
import { pushDatabaseSchemas, startInfra } from './containers';

declare module 'vitest' {
  export interface ProvidedContext {
    infraEnv: Record<string, string>;
  }
}

export function runInfraSetup(descriptors: InfraDescriptor[]) {
  return async function setup(project: TestProject) {
    console.log('\n🧪 Global setup: Starting backend test environment...\n');
    console.log(`   📋 Infra: [${descriptors.map((d) => d.name).join(', ')}]`);

    const infra = await startInfra(descriptors);
    project.provide('infraEnv', infra.env);
    console.log('   📤 Provided to test workers:', infra.env);

    if (descriptors.some((d) => d.name === 'postgres')) {
      const targetSchema = project.config.env.NEXT_PUBLIC_WEBAPP;
      if (!targetSchema) {
        throw new Error(
          'NEXT_PUBLIC_WEBAPP is required to name the schema to push into',
        );
      }
      // drizzle-kit push reads the connection from process.env; test.env doesn't
      // reach this main process, so seed it from the container's resolved values
      // before spawning.
      Object.assign(process.env, infra.env, {
        NEXT_PUBLIC_WEBAPP: targetSchema,
      });
      await pushDatabaseSchemas(targetSchema, infra.repoRoot);
    }

    console.log('\n✅ Global setup complete!\n');
    return async () => {
      console.log('\n🧹 Global teardown: Cleaning up...\n');
      await infra.stop();
      console.log('✅ Global teardown complete!\n');
    };
  };
}
