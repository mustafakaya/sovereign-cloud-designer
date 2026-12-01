import { extractDocument } from './extract';

self.onmessage = async (event: MessageEvent<{ type: string; name: string; buffer: ArrayBuffer }>) => {
  if (event.data.type !== 'extract') return;
  try { self.postMessage({ type: 'document-result', document: await extractDocument(event.data.name, event.data.buffer) }); }
  catch (error) { self.postMessage({ type: 'document-result', error: error instanceof Error ? error.message : 'Document extraction failed.' }); }
};
