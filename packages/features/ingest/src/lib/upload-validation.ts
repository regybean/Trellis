export const ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.txt'] as const;
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

export function validateFiles(files: readonly File[]): string[] {
  const errors: string[] = [];
  const accepted: readonly string[] = ACCEPTED_EXTENSIONS;
  for (const file of files) {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!accepted.includes(ext)) {
      errors.push(`Unsupported file format: ${file.name}`);
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      errors.push(`File too large (max 50MB): ${file.name}`);
    }
  }
  return errors;
}

export function appendFiles(current: readonly File[], picked: readonly File[]) {
  const seen = new Set(current.map((file) => fileKey(file)));
  const added = picked.filter((file) => !seen.has(fileKey(file)));
  return [...current, ...added];
}

export function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}
