'use client';

import { useEffect, useReducer } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TRPCClientError } from '@trpc/client';
import { useSubscription } from '@trpc/tanstack-react-query';
import { toast } from 'react-toastify';

import { useGenericErrorHandler } from '@acme/hooks';

import {
  ACCEPTED_EXTENSIONS,
  MAX_FILE_SIZE_BYTES,
  validateFiles,
} from '../lib/upload-validation';
import { useTRPC } from '../trpc/react';
import {
  deriveCompletedJobIds,
  deriveFiles,
  deriveSummary,
  ingestProgressReducer,
  initialProgressState,
} from './ingest-progress-reducer';

async function putFileToS3(file: File, presignedUrl: string) {
  const response = await fetch(presignedUrl, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type },
  });
  if (!response.ok) {
    throw new Error(`Failed to upload ${file.name}: ${response.statusText}`);
  }
}

const reasonMessage = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);

export function useDocumentUpload() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const handleGenericError = useGenericErrorHandler();
  const [state, dispatch] = useReducer(
    ingestProgressReducer,
    initialProgressState,
  );

  const reportError = (error: unknown) => {
    if (error instanceof TRPCClientError || error instanceof Error) {
      toast.error(error.message, { autoClose: 6000, closeButton: true });
    } else {
      handleGenericError();
    }
  };

  const presign = useMutation(
    trpc.documents.getPresignedUploadUrls.mutationOptions({
      onError: reportError,
    }),
  );

  const start = useMutation(
    trpc.documents.startIngestJob.mutationOptions({ onError: reportError }),
  );

  const snapshot = useQuery(
    trpc.documents.progressSnapshot.queryOptions(undefined, { retry: false }),
  );

  useEffect(() => {
    if (!snapshot.isSuccess) return;
    dispatch({ type: 'hydrate', uploads: snapshot.data.uploads });
  }, [snapshot.isSuccess, snapshot.data]);

  useSubscription({
    ...trpc.documents.progress.subscriptionOptions({
      sinceId: snapshot.data?.lastId,
    }),
    enabled: snapshot.isSuccess,
    onData: ({ data: event }) =>
      dispatch(
        event.stage === 'failed'
          ? { type: 'serverStage', ...event, stage: 'failed' }
          : { type: 'serverStage', ...event, stage: event.stage },
      ),
  });

  const upload = async (files: File[], dataSourceId: string) => {
    if (files.length === 0) return;

    const validationErrors = validateFiles(files);
    if (validationErrors.length > 0) {
      toast.error(validationErrors.join('\n'), { autoClose: 6000 });
      return;
    }

    let presigned;
    try {
      presigned = await presign.mutateAsync({
        dataSourceId,
        files: files.map((file) => ({
          filename: file.name,
          contentType: file.type || 'application/octet-stream',
        })),
      });
    } catch {
      return;
    }
    const { jobId, uploads } = presigned;
    dispatch({
      type: 'presigned',
      jobId,
      dataSourceId,
      uploads: uploads.map((u) => ({
        uploadId: u.uploadId,
        filename: u.filename,
      })),
    });

    const results = await Promise.allSettled(
      files.map((file, i) => {
        const target = uploads.at(i);
        if (!target) throw new Error(`No presigned URL for file: ${file.name}`);
        return putFileToS3(file, target.uploadUrl);
      }),
    );

    const puttable: typeof uploads = [];
    for (const [i, result] of results.entries()) {
      const target = uploads.at(i);
      if (!target) continue;
      if (result.status === 'fulfilled') {
        puttable.push(target);
        continue;
      }
      dispatch({
        type: 'putFailed',
        uploadId: target.uploadId,
        error: reasonMessage(result.reason),
      });
    }

    if (puttable.length === 0) return;

    const uploadIds = puttable.map((u) => u.uploadId);
    try {
      await start.mutateAsync({
        jobId,
        dataSourceId,
        uploads: puttable.map((u) => ({
          uploadId: u.uploadId,
          filename: u.filename,
          s3Key: u.s3Key,
        })),
      });
      dispatch({ type: 'enqueued', uploadIds });
    } catch {
      dispatch({
        type: 'enqueueFailed',
        uploadIds,
        error: 'Failed to start ingest job',
      });
    }
  };

  const files = deriveFiles(state);
  const summary = deriveSummary(files);
  const completedKey = [...deriveCompletedJobIds(files)]
    .toSorted((a, b) => a.localeCompare(b))
    .join(',');

  useEffect(() => {
    if (completedKey.length === 0) return;
    void queryClient.invalidateQueries(trpc.documents.list.pathFilter());
    dispatch({ type: 'retire', jobIds: completedKey.split(',') });
  }, [completedKey, queryClient, trpc.documents.list]);

  return {
    upload,
    files,
    summary,
    accept: ACCEPTED_EXTENSIONS.join(','),
    maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
  };
}
