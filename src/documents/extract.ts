import { unzipSync, zipSync, strFromU8 } from 'fflate';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { IMPORT_LIMITS, type ExtractedDocument, type SourceBlock } from './contracts';

export function readOfficeZip(bytes: Uint8Array) {
  let total = 0;
  let entries = 0;
  return unzipSync(bytes, { filter: (entry) => {
    total += entry.originalSize;
    entries++;
    if (total > IMPORT_LIMITS.expandedBytes || entries > IMPORT_LIMITS.entries)
      throw new Error('Office document exceeds the expanded-content budget (64 MiB / 5000 entries).');
    return true;
  } });
}

export async function extractDocument(name: string, buffer: ArrayBuffer): Promise<ExtractedDocument> {
  const bytes = new Uint8Array(buffer);
  const byteLength = buffer.byteLength;
  const format = name.split('.').pop()!.toLowerCase() as ExtractedDocument['format'];
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (n) => n.toString(16).padStart(2, '0')).join('');
  const id = crypto.randomUUID();
  const blocks: SourceBlock[] = [];
  const warnings: string[] = [];
  let characters = 0;
  const add = (text: string, locator: string, kind: SourceBlock['kind'], section = '', page?: number) => {
    characters += text.length;
    if (characters > IMPORT_LIMITS.characters) throw new Error('Document exceeds the 2 million character extraction budget.');
    if (text.trim()) blocks.push({ id: `${id}:${blocks.length}`, documentId: id, text: text.trim(), locator, kind, section, ...(page ? { page } : {}) });
  };
  if (format === 'txt') {
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw new Error('TXT must use UTF-8 encoding. Convert the file and retry; no text was discarded.'); }
    let section = '';
    text.split(/\r?\n/).forEach((line, i) => {
      if (/^(?:#{1,6}\s|\d+(?:\.\d+)*[.)]?\s)/.test(line)) section = line.slice(0, 200);
      add(line, `Line ${i + 1}`, 'paragraph', section);
    });
  } else if (format === 'pdf') {
    if (!new TextDecoder().decode(bytes.slice(0, 1024)).includes('%PDF-')) throw new Error('Invalid PDF signature.');
    const pdfjs = await import('pdfjs-dist');
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
    const task = pdfjs.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true });
    const pdf = await task.promise;
    try {
      if (pdf.numPages > IMPORT_LIMITS.pages) throw new Error('PDF exceeds the 500-page extraction budget.');
      warnings.push('PDF heading/table reconstruction is best-effort. Review reading order against the original.');
      for (let page = 1; page <= pdf.numPages; page++) {
        try {
          const current = await pdf.getPage(page);
          const content = await current.getTextContent();
          const text = content.items.map((item) => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('');
          if (!text.trim()) warnings.push(`Page ${page}: no readable text. OCR unavailable; review the original page.`);
          else add(text, `Page ${page}`, 'page', '', page);
          current.cleanup();
        } catch (error) {
          if (error instanceof Error && error.message.includes('budget')) throw error;
          warnings.push(`Page ${page}: extraction failed (${error instanceof Error ? error.message : 'unknown error'}). Review original; OCR unavailable.`);
        }
      }
    } finally { await task.destroy(); }
  } else if (format === 'docx' || format === 'xlsx') {
    if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Invalid Office ZIP signature; encrypted Office files are not supported.');
    const zip = readOfficeZip(bytes);
    if (!zip['[Content_Types].xml']) throw new Error('Invalid Office document package.');
    if (format === 'docx') {
      if (!zip['word/document.xml']) throw new Error('DOCX has no word/document.xml.');
      const parser = new XMLParser({ preserveOrder: true, ignoreAttributes: false, processEntities: false });
      const parsePart = (path: string) => {
        const xml = strFromU8(zip[path]);
        if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DTD/entity declarations are not allowed in uploaded Office XML.');
        if (XMLValidator.validate(xml) !== true) throw new Error(`Unreadable XML part: ${path}`);
        const tree: unknown = parser.parse(xml);
        let paragraph = 0;
        const textOf = (value: unknown): string => {
          if (Array.isArray(value)) return value.map(textOf).join('');
          if (!value || typeof value !== 'object') return '';
          return Object.entries(value).map(([key, child]) => key === '#text' ? String(child) : key === 'w:tab' ? '\t' : key === 'w:br' ? '\n' : key.startsWith(':') ? '' : textOf(child)).join('');
        };
        let section = '';
        const walk = (value: unknown) => {
          if (Array.isArray(value)) { value.forEach(walk); return; }
          if (!value || typeof value !== 'object') return;
          for (const [key, child] of Object.entries(value)) {
            if (key === 'w:tbl') {
              const rows: string[] = [];
              const collect = (v: unknown) => {
                if (Array.isArray(v)) { v.forEach(collect); return; }
                if (!v || typeof v !== 'object') return;
                for (const [k, c] of Object.entries(v)) {
                  if (k === 'w:tr' && Array.isArray(c)) rows.push(c.filter((cell) => cell && typeof cell === 'object' && 'w:tc' in cell).map(textOf).join(' | '));
                  else collect(c);
                }
              };
              collect(child);
              add(rows.join('\n'), `${path} table near paragraph ${paragraph + 1}`, 'table', section);
            } else if (key === 'w:p') {
              const text = textOf(child);
              paragraph++;
              if (/heading/i.test(JSON.stringify(child))) section = text.slice(0, 200);
              add(text, `${path} paragraph ${paragraph}`, 'paragraph', section);
            } else if (!key.startsWith(':')) walk(child);
          }
        };
        walk(tree);
      };
      for (const path of Object.keys(zip).filter((p) => /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(p))) parsePart(path);
      warnings.push('DOCX has no reliable page numbering. Tables retain row/cell separators; check merged cells and drawings.');
      if (Object.keys(zip).some((p) => p.startsWith('word/media/'))) warnings.push('Embedded images may contain unreadable requirements. OCR unavailable.');
      warnings.push('Comments, tracked-change interpretation, text in drawings and embedded objects require original-document review.');
    } else {
      if (!zip['xl/workbook.xml']) throw new Error('XLSX has no xl/workbook.xml.');
      const ExcelJS = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      // Repackage bounded extracted entries so a second ZIP reader cannot inflate the original archive differently.
      const boundedPackage = Uint8Array.from(zipSync(zip, { level: 0 })).buffer;
      await workbook.xlsx.load(boundedPackage);
      let cells = 0;
      workbook.eachSheet((sheet) => {
        sheet.eachRow((row, rowNumber) => {
          const values: string[] = [];
          row.eachCell({ includeEmpty: false }, (cell) => {
            if (++cells > IMPORT_LIMITS.cells) throw new Error('Spreadsheet exceeds the 100,000-cell extraction budget.');
            if (cell.formula) warnings.push(`${sheet.name}!${cell.address}: formula was not executed; cached value only.`);
            values.push(`${cell.address}: ${cell.text}`);
          });
          add(values.join(' | '), `${sheet.name}!row ${rowNumber}`, 'row', sheet.name);
        });
        if (sheet.state !== 'visible') warnings.push(`${sheet.name}: hidden worksheet included.`);
      });
      warnings.push('Spreadsheet formulas/external links/macros are never executed. Review merged cells, drawings and embedded objects in the original.');
    }
  } else throw new Error('Unsupported document format.');
  if (!blocks.length) warnings.push('No readable content extracted. Review the original; no requirements can be inferred from this file.');
  return { id, name, bytes: byteLength, format, digest, blocks, warnings };
}
