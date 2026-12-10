'use client';

import type { ReactNode } from 'react';
import { useId } from 'react';
import { Loader2 } from 'lucide-react';

import { Button } from '../ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';

interface CredentialFieldProps extends Omit<
  React.ComponentProps<typeof Input>,
  'id' | 'aria-invalid'
> {
  label: string;
  error?: string;
  description?: ReactNode;
}

export function CredentialField({
  label,
  error,
  description,
  ...inputProps
}: CredentialFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const descriptionId = `${id}-description`;
  const invalid = error !== undefined;

  const describedBy =
    [
      description === undefined ? undefined : descriptionId,
      invalid ? errorId : undefined,
    ]
      .filter((value) => value !== undefined)
      .join(' ') || undefined;

  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        {...inputProps}
      />
      {description !== undefined && (
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
      )}
      {invalid && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}

interface AuthSubmitButtonProps {
  pending: boolean;
  label: string;
  pendingLabel: string;
}

export function AuthSubmitButton({
  pending,
  label,
  pendingLabel,
}: AuthSubmitButtonProps) {
  return (
    <Button type="submit" disabled={pending} aria-busy={pending}>
      {pending && <Loader2 className="animate-spin" />}
      {pending ? pendingLabel : label}
    </Button>
  );
}
