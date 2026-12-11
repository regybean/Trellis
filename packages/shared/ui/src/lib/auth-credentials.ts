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
 * First renderable message in TanStack Form's `meta.errors` (a string or an
 * issue's `message`), else `undefined`.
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
   * Called with validated credentials. Resolves `null` on success, else the
   * error message to render.
   */
  onSubmit: (credentials: Credentials) => Promise<string | null>;
  className?: string;
}
