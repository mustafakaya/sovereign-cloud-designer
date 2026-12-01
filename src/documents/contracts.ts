import { z } from 'zod';

export const IMPORT_LIMITS = { files: 20, fileBytes: 25 * 1024 ** 2, totalBytes: 100 * 1024 ** 2, expandedBytes: 64 * 1024 ** 2, entries: 5000, characters: 2_000_000, pages: 500, cells: 100_000, milliseconds: 60_000 };
export const sourceBlockSchema = z.object({
  id: z.string(), documentId: z.string(), text: z.string().max(IMPORT_LIMITS.characters), section: z.string(),
  page: z.number().int().positive().optional(), locator: z.string(),
  kind: z.enum(['paragraph', 'table', 'row', 'page']),
});
export type SourceBlock = z.infer<typeof sourceBlockSchema>;
export const documentSchema = z.object({
  id: z.string(), name: z.string(), format: z.enum(['pdf', 'docx', 'xlsx', 'txt']),
  bytes: z.number().nonnegative(), digest: z.string(), blocks: z.array(sourceBlockSchema).max(100000), warnings: z.array(z.string()),
});
export type ExtractedDocument = z.infer<typeof documentSchema>;

export function validateFiles(files: Pick<File, 'name' | 'size'>[]) {
  if (!files.length) throw new Error('Select at least one document.');
  if (files.length > IMPORT_LIMITS.files) throw new Error('A session supports at most 20 documents.');
  let total = 0;
  for (const file of files) {
    if (!/\.(pdf|docx|xlsx|txt)$/i.test(file.name)) throw new Error(`Unsupported document: ${file.name}`);
    if (file.size > IMPORT_LIMITS.fileBytes) throw new Error(`${file.name}: maximum file size is 25 MiB.`);
    total += file.size;
  }
  if (total > IMPORT_LIMITS.totalBytes) throw new Error('Maximum combined upload size is 100 MiB.');
}
