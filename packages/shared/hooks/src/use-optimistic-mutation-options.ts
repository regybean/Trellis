'use client';

import type { DataTag, QueryKey } from '@tanstack/react-query';
import type { TRPCClientErrorLike } from '@trpc/client';
import type { AnyRouter } from '@trpc/server';
import { useQueryClient } from '@tanstack/react-query';

import { useGenericErrorHandler } from './use-generic-error-handler';

/**
 * Optimistic-mutation options fragment: cancel in-flight queries, snapshot,
 * apply `patch`, roll back and toast on error, invalidate on settle.
 * `taggedKey` must be a tagged key (`trpc.<path>.queryKey()` or
 * `queryOptions(...).queryKey`).
 *
 * ```ts
 * useMutation(
 *   trpc.chat.delete.mutationOptions(
 *     useOptimisticMutationOptions(listKey, (conversations, { sessionId }) =>
 *       conversations?.filter((c) => c.sessionId !== sessionId),
 *     ),
 *   ),
 * );
 * ```
 *
 * See ../docs/adr/0002-optimistic-mutation-protocol-as-a-fragment.md
 */
export function useOptimisticMutationOptions<TData, TVariables>(
  taggedKey: DataTag<QueryKey, TData, unknown>,
  patch: (
    previous: TData | undefined,
    variables: TVariables,
  ) => TData | undefined,
) {
  const queryClient = useQueryClient();
  const handleError = useGenericErrorHandler();

  const queryKey: QueryKey = taggedKey;

  return {
    onMutate: async (variables: TVariables) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TData>(queryKey);
      queryClient.setQueryData<TData>(queryKey, (current) =>
        patch(current, variables),
      );
      return { previous };
    },
    onError: (
      error: TRPCClientErrorLike<AnyRouter>,
      _variables: TVariables,
      context: { previous: TData | undefined } | undefined,
    ) => {
      // `setQueryData` ignores `undefined`, so a mutation that failed before
      // `onMutate` ran — or one whose query held nothing to snapshot — leaves
      // the cache alone and waits for the settle invalidation.
      queryClient.setQueryData<TData>(queryKey, context?.previous);
      handleError(error);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  };
}
