import { documentSchema, IMPORT_LIMITS, validateFiles, type ExtractedDocument } from './contracts';

export async function importDocuments(files: File[], signal: AbortSignal, progress: (message: string) => void): Promise<ExtractedDocument[]> {
  validateFiles(files);
  const documents: ExtractedDocument[] = [];
  for (const [index, file] of files.entries()) {
    signal.throwIfAborted();
    progress(`Extracting ${index + 1}/${files.length}: ${file.name}`);
    const buffer = await file.arrayBuffer();
    const document = await new Promise<ExtractedDocument>((resolve, reject) => {
      const worker = new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' });
      const finish = () => { worker.terminate(); clearTimeout(timer); signal.removeEventListener('abort', abort); };
      const abort = () => { finish(); reject(new Error('Import cancelled; no design changes applied.')); };
      const timer = setTimeout(() => { finish(); reject(new Error(`${file.name}: extraction exceeded 60 seconds. No partial content was silently accepted.`)); }, IMPORT_LIMITS.milliseconds);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = (event: MessageEvent<{ type?: string; document?: unknown; error?: string }>) => {
        if (event.data.type !== 'document-result') return;
        finish();
        if (event.data.error) reject(new Error(`${file.name}: ${event.data.error}`));
        else {
          const parsed = documentSchema.safeParse(event.data.document);
          if (parsed.success) resolve(parsed.data); else reject(new Error(`${file.name}: invalid extraction result: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`));
        }
      };
      worker.onerror = (event) => { finish(); reject(new Error(`${file.name}: parser worker failed: ${event.message}`)); };
      if (signal.aborted) abort(); else worker.postMessage({ type: 'extract', name: file.name, buffer }, [buffer]);
    });
    documents.push(document);
  }
  return documents;
}
