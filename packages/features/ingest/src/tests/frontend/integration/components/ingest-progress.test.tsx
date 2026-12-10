import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import '@testing-library/jest-dom';

import type {
  PerFileProgress,
  ProgressSummary,
  Stage,
} from '../../../../hooks/ingest-progress-reducer';
import { IngestProgressView } from '../../../../components/ingest-progress';
import {
  deriveFiles,
  deriveSummary,
} from '../../../../hooks/ingest-progress-reducer';

const file = (
  over: {
    jobId?: string;
    uploadId?: string;
    filename?: string;
    stage?: Stage;
    error?: string;
  } = {},
): PerFileProgress => {
  const base = {
    jobId: over.jobId ?? 'job-1',
    dataSourceId: '11111111-1111-4111-8111-111111111111',
    uploadId: over.uploadId ?? 'u1',
    filename: over.filename ?? 'doc.pdf',
  };
  const stage = over.stage ?? 'parsing';
  return stage === 'failed'
    ? { ...base, stage, error: over.error ?? 'failed' }
    : { ...base, stage };
};

const renderView = (files: PerFileProgress[], summary?: ProgressSummary) =>
  render(
    <IngestProgressView
      files={files}
      summary={summary ?? deriveSummary(files)}
    />,
  );

describe('IngestProgressView', () => {
  it('renders nothing when there are no files', () => {
    const { container } = renderView([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders one row per file with its stage pill', () => {
    renderView([
      file({ uploadId: 'u1', filename: 'a.pdf', stage: 'parsing' }),
      file({ uploadId: 'u2', filename: 'b.pdf', stage: 'done' }),
    ]);

    expect(screen.getByText('a.pdf')).toBeInTheDocument();
    expect(screen.getByText('b.pdf')).toBeInTheDocument();
    expect(screen.getByText('Parsing')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
  });

  it('shows the in-list error line only for a failed file', () => {
    renderView([
      file({ uploadId: 'u1', filename: 'ok.pdf', stage: 'embedding' }),
      file({
        uploadId: 'u2',
        filename: 'bad.pdf',
        stage: 'failed',
        error: 'unparseable document',
      }),
    ]);

    expect(screen.getByText('unparseable document')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getAllByText(/unparseable document/)).toHaveLength(1);
  });

  it('renders the summary strip while a batch is in progress', () => {
    renderView([
      file({ uploadId: 'u1', stage: 'done' }),
      file({ uploadId: 'u2', stage: 'parsing' }),
      file({ uploadId: 'u3', stage: 'uploading' }),
    ]);

    expect(screen.getByText('Ingesting 2 of 3…')).toBeInTheDocument();
    expect(screen.getByText('1 done · 0 failed')).toBeInTheDocument();
  });

  it('shows "Ingest complete" once every file is terminal', () => {
    renderView([
      file({ uploadId: 'u1', stage: 'done' }),
      file({ uploadId: 'u2', stage: 'failed', error: 'x' }),
    ]);

    expect(screen.getByText('Ingest complete')).toBeInTheDocument();
    expect(screen.getByText('1 done · 1 failed')).toBeInTheDocument();
  });

  it('renders from reducer-derived state end to end', () => {
    const files = deriveFiles({
      byId: {
        u1: file({ uploadId: 'u1', filename: 'x.pdf', stage: 'done' }),
      },
      order: ['u1'],
    });
    renderView(files);
    expect(screen.getByText('x.pdf')).toBeInTheDocument();
    expect(screen.getByText('Ingest complete')).toBeInTheDocument();
  });
});
