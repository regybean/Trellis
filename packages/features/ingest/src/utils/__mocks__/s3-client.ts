import { vi } from 'vitest';

export const s3Client = {};
export const generatePresignedUploadUrl = vi.fn();
export const downloadFileFromS3 = vi.fn();
export const deleteFilesFromS3 = vi.fn();
