'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';

import { auth } from '~/server/auth';

const setRoleInput = z.object({
  userId: z.string().min(1),
  role: z.enum(['admin', 'user']),
});

export async function setRole(input: z.infer<typeof setRoleInput>) {
  const { userId, role } = setRoleInput.parse(input);

  await auth.api.setRole({
    body: { userId, role },
    headers: await headers(),
  });

  revalidatePath('/admin');
}
