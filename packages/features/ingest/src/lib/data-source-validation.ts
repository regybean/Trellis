import { z } from 'zod';

const fold = (name: string) => name.trim().toLowerCase();

export function findNameCollision<T extends { name: string }>(
  sources: readonly T[],
  name: string,
) {
  const candidate = fold(name);
  if (candidate.length === 0) return;
  return sources.find((source) => fold(source.name) === candidate);
}

export const collisionMessage = (existingName: string) =>
  `You already have a data source called "${existingName}".`;

export const dataSourceNameSchema = (sources: readonly { name: string }[]) =>
  z
    .string()
    .trim()
    .min(1, 'Name your data source.')
    .superRefine((name, ctx) => {
      const clash = findNameCollision(sources, name);
      if (!clash) return;
      ctx.addIssue({ code: 'custom', message: collisionMessage(clash.name) });
    });

export function headroomFor({
  documentCount,
  cap,
}: {
  documentCount: number;
  cap: number | undefined;
}) {
  if (cap === undefined) return;
  return Math.max(cap - documentCount, 0);
}

export const headroomMessage = (slots: number) =>
  slots === 0
    ? 'That data source is full.'
    : `That data source has room for ${slots} more document${plural(slots)}.`;

const plural = (count: number) => (count === 1 ? '' : 's');
