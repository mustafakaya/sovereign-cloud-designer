import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { architectureFixture } from '../tests/fixtures/architecture';

test.skip(process.env.VITE_ENABLE_RFP_IMPORT !== 'true', 'RFI/RFP import is disabled by default.');

const token = 'synthetic-backend-token-not-a-model-key';
const brief = 'Harbor Customer Portal: customers need a self-service order portal integrated with the existing ERP over private connectivity.';

test('RFP generates and refines a non-AI architecture without sizing inputs, with consent and source-linked exports', async ({ page }) => {
  const requests: { instructions: string; documents: { blocks: { id: string }[] }[]; previousProposal: unknown }[] = [];
  await page.route('**/api/architect/status', async (route) => {
    expect(route.request().headers().authorization).toBe(`Bearer ${token}`);
    await route.fulfill({ json: { configured: true, provider: 'azure', model: 'test-deployment', destination: 'https://approved.example', inputCharacters: 180000 } });
  });
  await page.route('**/api/architect/generate', async (route) => {
    const request = route.request().postDataJSON();
    requests.push(request);
    const proposal = architectureFixture(request.documents[0].blocks[0].id);
    if (request.instructions.includes('queued')) proposal.connections[0].name = 'Queued ERP integration';
    if (request.instructions.includes('invalid citation')) proposal.requirements[0].sourceIds = ['invented'];
    await route.fulfill({ json: { proposal, warnings: ['Review the proposed architecture.'], model: 'test-deployment', generatedAt: new Date().toISOString() } });
  });
  await page.goto('/');
  const manual = await page.evaluate(() => localStorage.getItem('spcd-v12'));
  await page.getByRole('button', { name: 'Import RFI/RFP', exact: true }).click();
  await page.getByLabel('RFI/RFP documents').setInputFiles({ name: 'portal-rfp.txt', mimeType: 'text/plain', buffer: Buffer.from(brief) });
  const dialog = page.getByRole('dialog', { name: 'AI Solution Architect' });
  const generate = dialog.getByRole('button', { name: 'Generate architecture proposal', exact: true });
  await expect(generate).toBeDisabled();
  await dialog.getByLabel('Backend access token (memory only)', { exact: true }).fill(token);
  await dialog.getByRole('button', { name: 'Check model connection' }).click();
  await expect(dialog.getByText('Model ready:', { exact: false })).toBeVisible();
  expect(requests).toHaveLength(0);
  const consent = dialog.getByRole('checkbox', { name: 'I authorize sending', exact: false });
  await consent.check();
  await generate.click();
  await expect(dialog.getByRole('heading', { name: 'Harbor Customer Portal', exact: true })).toBeVisible();
  await expect(dialog.getByTestId('proposal-diagram').locator('.react-flow__node')).toHaveCount(2);
  await expect(dialog.getByTestId('proposal-diagram').locator('.react-flow__edge')).toHaveCount(1);
  expect(requests).toHaveLength(1);
  expect(requests[0].previousProposal).toBeNull();
  await dialog.getByTestId('proposal-diagram').getByText('Customer portal', { exact: true }).click();
  await expect(dialog.getByRole('article', { name: 'Selected architecture element' })).toContainText('Authenticate customers');
  await dialog.getByRole('button', { name: 'Mark proposal reviewed', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Reopen review', exact: true })).toBeVisible();
  await dialog.getByLabel('Review instructions for the next proposal revision').fill('Use a queued ERP integration.');
  await expect(consent).not.toBeChecked();
  await consent.check();
  await dialog.getByRole('button', { name: 'Refine architecture proposal', exact: true }).click();
  await expect(dialog.getByTestId('proposal-diagram').getByText('Queued ERP integration', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Mark proposal reviewed', exact: true })).toBeVisible();
  expect(requests[1].previousProposal).not.toBeNull();
  await dialog.getByLabel('Review instructions for the next proposal revision').fill('invalid citation');
  await consent.check();
  await dialog.getByRole('button', { name: 'Refine architecture proposal', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('unknown source reference');
  await expect(dialog.getByTestId('proposal-diagram').getByText('Queued ERP integration', { exact: true })).toBeVisible();

  const jsonDownload = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Proposal JSON', exact: true }).click();
  const saved = await jsonDownload;
  const bytes = await readFile((await saved.path())!);
  const exported = JSON.parse(bytes.toString());
  expect(exported.kind).toBe('architecture-proposal');
  expect(exported.proposal.useCases[0].aiDetails).toBeNull();
  expect(exported.proposal.sizing.status).toBe('Not sized');
  expect(bytes.toString()).not.toContain(token);
  for (const kind of ['SVG', 'XLSX']) {
    const pending = page.waitForEvent('download');
    await dialog.getByRole('button', { name: `Proposal ${kind}`, exact: true }).click();
    expect(await (await pending).failure()).toBeNull();
  }
  const popup = page.waitForEvent('popup');
  await dialog.getByRole('button', { name: 'Proposal report / Print to PDF' }).click();
  const report = await popup;
  await expect(report.getByRole('heading', { name: 'Connections and data flows', exact: true })).toBeVisible();
  await report.close();
  await dialog.getByRole('button', { name: 'Open generated architecture', exact: true }).click();
  await expect(page.getByTestId('project-name')).toHaveText('Harbor Customer Portal');
  await expect(page.getByTestId('proposal-diagram')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('spcd-v12'))).toBe(manual);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(token);

  await page.getByLabel('Import design', { exact: false }).setInputFiles({ name: 'architecture-proposal.json', mimeType: 'application/json', buffer: bytes });
  await expect(page.getByTestId('proposal-diagram')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark proposal reviewed', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Return to infrastructure sizing', exact: true }).click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('spcd-v12'))).toBe(manual);
});

test('missing backend is an explicit error, never a keyword-generated success', async ({ page }) => {
  await page.route('**/api/architect/status', (route) => route.fulfill({ status: 503, json: { error: 'Approved model backend is not configured.' } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Import RFI/RFP', exact: true }).click();
  await page.getByLabel('RFI/RFP documents').setInputFiles({ name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from(brief) });
  const dialog = page.getByRole('dialog', { name: 'AI Solution Architect' });
  await dialog.getByLabel('Backend access token (memory only)', { exact: true }).fill(token);
  await dialog.getByRole('button', { name: 'Check model connection' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Approved model backend is not configured.');
  await expect(dialog.getByRole('button', { name: 'Generate architecture proposal', exact: true })).toBeDisabled();
  await expect(dialog.getByTestId('proposal-diagram')).toHaveCount(0);
});
