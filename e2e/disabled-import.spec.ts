import { expect, test } from '@playwright/test';

test('RFI/RFP entry is hidden by default while manual design import remains available', async ({ page }) => {
  test.skip(process.env.VITE_ENABLE_RFP_IMPORT === 'true', 'RFI/RFP import was explicitly enabled.');
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Import RFI/RFP', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'AI Solution Architect' })).toHaveCount(0);
  const designImport = page.getByLabel('Import design', { exact: false });
  await expect(designImport).toHaveCount(1);
  await designImport.setInputFiles({
    name: 'manual-design.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ project: 'Imported manual design', vm: 10 })),
  });
  await expect(page.getByTestId('project-name')).toHaveText('Imported manual design');
  await expect(page.getByTestId('canvas')).toBeVisible();
});
