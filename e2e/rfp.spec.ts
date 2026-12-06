import { expect, test } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import ExcelJS from 'exceljs';
import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';

test.skip(process.env.VITE_ENABLE_RFP_IMPORT !== 'true', 'RFI/RFP import is disabled by default.');

function pdf(text: string) {
  const content = `BT /F1 12 Tf 40 760 Td (${text.replace(/[()\\]/g, '\\$&')}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(document.length); document += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = document.length;
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  document += offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(document);
}

test('four document formats extract in browser workers with source provenance and OCR warnings', async ({ page }) => {
  test.setTimeout(90000);
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet('Requirements').addRow(['REQ-XLSX', 'Support 50 VMs']);
  const xlsx = await workbook.xlsx.writeBuffer();
  const docx = zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8('<w:document xmlns:w="urn:test"><w:body><w:p><w:r><w:t>REQ-DOCX Data residency required.</w:t></w:r></w:p></w:body></w:document>'),
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Import RFI/RFP', exact: true }).click();
  await page.getByLabel('RFI/RFP documents').setInputFiles([
    { name: 'customer.pdf', mimeType: 'application/pdf', buffer: pdf('REQ-PDF Support 100 VMs') },
    { name: 'security.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from(docx) },
    { name: 'sizing.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(xlsx) },
    { name: 'offline.txt', mimeType: 'text/plain', buffer: Buffer.from('Platform must operate disconnected.') },
  ]);
  const dialog = page.getByRole('dialog', { name: 'AI Solution Architect' });
  const accessibility = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(accessibility.violations).toEqual([]);
  await expect(dialog.getByRole('heading', { name: 'Requirements analysis', exact: true }).or(dialog.getByRole('alert'))).toBeVisible({ timeout: 60000 });
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByRole('heading', { name: 'customer.pdf' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'sizing.xlsx' })).toBeVisible();
  await dialog.getByText('Original extracted content', { exact: true }).first().click();
  await expect(dialog.getByText(/Page 1:.*Support 100 VMs/)).toBeVisible();
  await dialog.getByRole('button', { name: '1. Upload documents', exact: true }).click();
  await page.getByLabel('RFI/RFP documents').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: pdf('') });
  await expect(dialog.getByText(/Page 1: no readable text. OCR unavailable/)).toBeVisible({ timeout: 60000 });
});

for (const mode of ['Connected', 'Disconnected'] as const) test(`${mode}: reviewed imports generate the shared architecture, export, and never persist customer data`, async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => { if (!request.url().startsWith('http://localhost:4173') && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) external.push(request.url()); });
  await page.goto('/');
  const manual = await page.evaluate(() => localStorage.getItem('spcd-v12'));
  const manualNodes = await page.getByTestId('kpi-nodes').innerText();
  await page.getByRole('button', { name: 'Import RFI/RFP', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'AI Solution Architect' });
  await page.getByLabel('RFI/RFP documents').setInputFiles([
    { name: 'secret-rfp.txt', mimeType: 'text/plain', buffer: Buffer.from('Support 500 VMs with 8 vCPU and 32 GB RAM.') },
    { name: 'duplicate.txt', mimeType: 'text/plain', buffer: Buffer.from('Support 500 VMs with 8 vCPU and 32 GB RAM.') },
  ]);
  await expect(dialog.getByText('1 statements retained.', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: '4. Architecture generation' }).click();
  await dialog.getByTestId('section-workloads').click();
  await dialog.getByRole('button', { name: 'Add virtual machines', exact: true }).click();
  if (mode === 'Disconnected') await dialog.getByRole('radio', { name: 'Disconnected', exact: true }).click();
  await dialog.getByRole('button', { name: '3. Requirements review' }).click();
  await dialog.getByRole('combobox', { name: 'Review', exact: true }).selectOption('Accepted');
  await dialog.getByRole('combobox', { name: 'Destination site', exact: true }).selectOption('cluster-1');
  await dialog.getByRole('combobox', { name: 'Workload group', exact: true }).selectOption({ label: 'Virtual machines' });
  await dialog.getByRole('button', { name: '4. Architecture generation' }).click();
  await dialog.getByLabel('Approve this mapping preview;', { exact: false }).check();
  await dialog.getByText(/Confirm values and engineering assumptions/).click();
  for (const input of await dialog.locator('.import-approval input').all()) await input.check();
  await dialog.getByRole('button', { name: 'Generate reviewed architecture in memory' }).click();
  await expect(dialog.getByRole('heading', { name: 'Validation & compliance', exact: true })).toBeVisible();
  await expect(dialog.getByRole('cell', { name: 'Requires validation', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Inspect generated architecture', exact: true }).click();
  await expect(page.getByTestId('node-site-1/cluster-1/phys.nodes')).toBeVisible();
  if (mode === 'Disconnected') await expect(page.getByTestId('node-site-1/cluster-1/ctrl.mgmt')).toHaveAttribute('data-count', '3');
  await expect(page.getByTestId('kpi-nodes')).not.toContainText('Primary nodes');
  await page.getByTestId('node-site-1/cluster-1/phys.nodes').click();
  await expect(page.getByTestId('inspector').getByText('Originating requirements and assumptions', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('spcd-v12'))).toBe(manual);
  await page.getByRole('button', { name: 'Import RFI/RFP', exact: true }).click();
  await dialog.getByRole('button', { name: '6. Export solution' }).click();
  let exportedJson: Buffer | undefined;
  for (const kind of ['JSON', 'XLSX', 'SVG']) {
    const pending = page.waitForEvent('download');
    await dialog.getByRole('button', { name: kind, exact: true }).click();
    const file = await pending;
    expect(await file.failure()).toBeNull();
    const bytes = await readFile((await file.path())!);
    if (kind === 'JSON') {
      exportedJson = bytes;
      const payload = JSON.parse(bytes.toString());
      expect(payload.version).toBe('13');
      expect(payload.requirements[0].sources).toHaveLength(2);
      expect(payload.sizing.cpu).toBe(1200);
      expect(payload.design.solution.sites[0].clusters[0].vms[0].count).toBe(500);
      expect(payload.requirements[0].sourceDocument).toBe('secret-rfp.txt');
      expect(payload.requirements[0].mappings.find((m: { field: string }) => m.field === 'ram').unit).toBe('GB/VM');
      expect(payload.architecture.nodes.some((n: { id: string }) => n.id === 'site-1/cluster-1/phys.nodes')).toBe(true);
    } else if (kind === 'XLSX') {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(bytes);
      expect(workbook.getWorksheet('Sizing')!.getCell('C2').value).toBe(1200);
      expect(workbook.getWorksheet('Compliance')!.getCell('B2').value).toBe('Requires validation');
    } else {
      expect(bytes.toString()).toContain('Planning candidate');
      expect(await page.evaluate((svg) => new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('parsererror').length, bytes.toString())).toBe(0);
    }
  }
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Solution report / Print to PDF' }).click();
  const report = await popup;
  await expect(report.getByRole('heading', { name: 'Compliance assessment', exact: true })).toBeVisible();
  await report.emulateMedia({ media: 'print' });
  await expect(report.getByRole('button', { name: 'Print / Save as PDF' })).toBeHidden();
  await report.close();
  await dialog.getByRole('button', { name: 'View architecture / close', exact: true }).click();
  await page.getByLabel('Import design', { exact: false }).setInputFiles({ name: 'reopened.json', mimeType: 'application/json', buffer: exportedJson! });
  await expect(dialog.getByRole('heading', { name: 'Requirements analysis', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '4. Architecture generation' }).click();
  await expect(dialog.getByLabel('Approve this mapping preview;', { exact: false })).not.toBeChecked();
  await expect(dialog.getByRole('button', { name: 'Generate reviewed architecture in memory' })).toBeDisabled();
  await dialog.getByRole('button', { name: '1. Upload documents' }).click();
  await page.getByLabel('RFI/RFP documents').setInputFiles({ name: 'replacement.txt', mimeType: 'text/plain', buffer: Buffer.from('Keep all customer data inside the country.') });
  await expect(dialog.getByRole('heading', { name: 'Requirements analysis', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'View architecture / close', exact: true }).click();
  await expect(page.getByTestId('kpi-nodes')).toHaveText(manualNodes, { useInnerText: true });
  await expect(page.getByRole('button', { name: 'Unsaved import · Restore manual', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('node-site-1/cluster-1/phys.nodes')).toHaveCount(0);
  expect(external).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('spcd-v12'))).toBe(manual);
});
