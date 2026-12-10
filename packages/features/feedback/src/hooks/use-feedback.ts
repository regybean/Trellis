'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useGenericErrorHandler } from '@acme/hooks';

import type { SubmitFeedbackRequest } from '../api/schemas/feedback-schema';
import { usePersistedQueryOptions, useTRPC } from '../trpc/react';

type Rating = SubmitFeedbackRequest['rating'];

export function useFeedback(messageId: string, threadId: string) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const handleError = useGenericErrorHandler();

  const persisted = usePersistedQueryOptions();
  const feedbackQuery = useQuery(
    trpc.feedback.forMessage.queryOptions({ messageId }, persisted),
  );

  const invalidate = () =>
    queryClient.invalidateQueries(
      trpc.feedback.forMessage.queryFilter({ messageId }),
    );

  const submitMutation = useMutation(
    trpc.feedback.submit.mutationOptions({
      onSettled: invalidate,
      onError: handleError,
    }),
  );

  const removeMutation = useMutation(
    trpc.feedback.remove.mutationOptions({
      onSettled: invalidate,
      onError: handleError,
    }),
  );

  const rating = feedbackQuery.data?.rating ?? null;

  const rate = (next: Rating) => {
    if (rating === next) {
      removeMutation.mutate({ messageId });
      return;
    }
    submitMutation.mutate({ messageId, threadId, rating: next });
  };

  return {
    rating,
    rate,
    isLoading: feedbackQuery.isLoading,
    isSaving: submitMutation.isPending || removeMutation.isPending,
  };
}
