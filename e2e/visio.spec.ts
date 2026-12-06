import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { initial } from '../src/domain/design';
import { toSolution } from '../src/domain/solution';

for (const mode of ['Connected', 'Disconnected', 'Multi-site'] as const) {
  test(`downloads editable ${mode} Visio architecture`, async ({ page }, testInfo) => {
    const design = { ...initial, mode: mode === 'Disconnected' ? 'Disconnected' as const : 'Connected' as const, dr: true, ai: ['RAG' as const], project: `Visio ${mode}` };
    const input = mode === 'Multi-site' ? { ...design, solution: toSolution(design) } : design;
    await page.addInitScript((d) => localStorage.setItem('spcd-v12', JSON.stringify(d)), input);
    await page.goto('/');
    await expect(page.getByTestId('canvas')).toBeVisible();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const downloadEvent = page.waitForEvent('download');
    await page.getByTestId('export-visio').click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe('sovereign-cloud-architecture.vsdx');
    const path = testInfo.outputPath('architecture.vsdx');
    await download.saveAs(path);
    const files = unzipSync(await readFile(path));
    const xml = strFromU8(files['visio/pages/page1.xml']);
    const expectedNodes = await page.locator('[data-testid^="node-"]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')!.slice(5)));
    for (const id of expectedNodes) expect(xml).toContain(`NameU="${id}"`);
    expect(xml).toContain('<Connect ');
    expect(xml).toContain('Type="Group"');
    expect(xml).toContain('ForeignData');
    expect(xml).toContain(`Visio ${mode}`);
    for (const [name, bytes] of Object.entries(files).filter(([name]) => name.endsWith('.png'))) {
      expect([...bytes.slice(0, 8)], name).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    }
    await expect(page.getByTestId('export-visio')).toBeEnabled();
    expect(errors).toEqual([]);
  });
}

test('reports icon export failures instead of downloading a partial diagram', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.route('**/icons/**', (route) => route.fulfill({ status: 503 }));
  const dialog = page.waitForEvent('dialog');
  await page.getByTestId('export-visio').click();
  const alert = await dialog;
  expect(alert.message()).toContain('Visio export failed. Visio icon unavailable:');
  await alert.accept();
  await expect(page.getByTestId('export-visio')).toBeEnabled();
});
