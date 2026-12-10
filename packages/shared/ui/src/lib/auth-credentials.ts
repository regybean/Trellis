import { z } from 'zod';

export const MIN_PASSWORD_LENGTH = 8;

export const signInSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});

export type SignInCredentials = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name'),
  email: z.email('Enter a valid email address'),
  password: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    ),
});

export type SignUpCredentials = z.infer<typeof signUpSchema>;

export const signUpFormSchema = signUpSchema
  .extend({ confirmPassword: z.string() })
  .refine((values) => values.password === values.confirmPassword, {
    error: 'Passwords do not match',
    path: ['confirmPassword'],
  });

/**
 * The message a field renders, read off TanStack Form's `meta.errors`.
 *
 * That array is typed as the union of every validator slot the field could
 * carry, so it is narrowed structurally here rather than asserted: a Standard
 * Schema validator contributes issue objects with a `message`, a plain function
 * validator contributes a bare string. Anything else counts as "no message"
 * rather than rendering `[object Object]` at the user.
 */
export function firstErrorMessage(errors: readonly unknown[]) {
  for (const error of errors) {
    if (typeof error === 'string') {
      return error;
    }

    if (typeof error === 'object' && error !== null && 'message' in error) {
      const { message } = error;

      if (typeof message === 'string') {
        return message;
      }
    }
  }
}

export interface AuthFormProps<Credentials> {
  /**
   * Called with validated credentials. Resolve `null` when the attempt
   * succeeded, or with the message to render when it did not — a rejected
   * credential is an outcome, not an exception, which is also the shape Better
   * Auth's client returns.
   */
  onSubmit: (credentials: Credentials) => Promise<string | null>;
  className?: string;
}
