import { z } from 'zod/v4';

const jsonText = z.string().transform((raw, ctx) => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    ctx.addIssue({
      code: 'custom',
      message: `Expected JSON, received: ${raw}`,
    });
    return z.NEVER;
  }
});

/**
 * Make a non-scalar or boolean key env-overridable: accept the authored literal
 * or a JSON string, both validated against `schema`. Zod's
 * `z.coerce.boolean()` turns `'false'` into `true`, so booleans go here.
 */
export function jsonEnv<TSchema extends z.ZodType>(schema: TSchema) {
  return z.union([schema, jsonText.pipe(schema)]);
}
