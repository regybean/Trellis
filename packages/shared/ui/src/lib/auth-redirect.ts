import { z } from 'zod';

/** Accepts only a same-site absolute path (single leading `/`); else `undefined`. */
const redirectTarget = z
  .unknown()
  .transform((value) =>
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//')
      ? value
      : undefined,
  )
  // `.optional()` on the *pipe*, not on `z.unknown()`: an unwrapped `unknown`
  // already makes an object key optional, but wrapping it in a transform loses
  // that, and TanStack Router reads the schema's input type to decide whether
  // `search` is required at every `<Link to="/sign-in">`.
  .optional();

/** The `?redirect=` search contract, for a router that parses search up front. */
export const authSearchSchema = z.object({ redirect: redirectTarget });

/** Normalise a raw `?redirect=` value to a same-site path, `/` by default. */
export function toSameSitePath(value: unknown) {
  return redirectTarget.parse(value) ?? '/';
}
