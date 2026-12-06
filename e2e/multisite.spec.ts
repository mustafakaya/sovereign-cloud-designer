import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const nodes = async (page: Page) => Number((await page.getByTestId('kpi-nodes').innerText()).split('\n')[0]);

async function openSection(page: Page, id: string) {
  const header = page.getByTestId(`section-${id}`);
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
}

test('multi-site planning keeps the familiar inputs, with site-scoped workloads and explicit recovery', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await page.goto('/');
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enable multi-site / mixed workloads' })).toHaveCount(0);
  await page.getByTestId('enable-multisite').click();

  const site = page.getByTestId('site-select');
  await expect(site).toHaveValue('site-primary');
  await expect(page.getByText('Every section below applies to this site only.')).toBeVisible();
  await expect(page.getByTestId('field-project')).toBeVisible();
  await expect(page.getByTestId('section-sovereignty')).toHaveCount(0);
  for (const key of ['dataResidency', 'operatorSovereignty', 'airGap', 'keyControl'])
    await expect(page.getByTestId(`toggle-${key}`)).toHaveCount(0);
  for (const id of ['connectivity', 'workloads', 'services', 'tenancy', 'infrastructure', 'oem', 'ai', 'security', 'bcdr', 'commercial'])
    await expect(page.getByTestId(`section-${id}`)).toBeVisible();

  await openSection(page, 'workloads');
  const config = page.getByTestId('config-panel');
  await expect(config.getByRole('button', { name: /VM group/i })).toHaveCount(0);
  for (const label of ['VMs', 'vCPU / VM', 'RAM / VM (GB)', 'Disk / VM (GB)', 'Growth (%)', 'vCPU : core']) await expect(config.getByText(label, { exact: true })).toBeVisible();
  await expect(config.getByText('Profile name')).toHaveCount(0);
  const before = await nodes(page);
  await page.getByTestId('field-vm').fill('600');
  await expect.poll(() => nodes(page)).toBeGreaterThan(before);
  const primaryNodes = await nodes(page);

  await config.getByText('Manage sites', { exact: true }).click();
  await config.getByRole('button', { name: 'Add site', exact: true }).click();
  await expect(site).not.toHaveValue('site-primary');
  await expect(page.getByTestId('field-vm')).toHaveValue('0');
  expect(await nodes(page)).toBeGreaterThanOrEqual(primaryNodes);
  await expect(config.getByText('starts with no workloads', { exact: false })).toBeVisible();

  await site.selectOption('site-primary');
  await expect(page.getByTestId('field-vm')).toHaveValue('600');

  await config.getByText('Advanced: different VM profiles', { exact: true }).click();
  await config.getByRole('button', { name: 'Add another VM profile', exact: true }).click();
  await expect(config.getByText('Profile name')).toHaveCount(2);
  await expect(page.getByTestId('field-vm-2')).toHaveValue('0');
  await config.getByRole('button', { name: 'Remove this profile' }).last().click();
  await expect(config.getByText('Profile name')).toHaveCount(0);

  await openSection(page, 'bcdr');
  await expect(config.getByText('Do not also enter the same workloads at the recovery site', { exact: false })).toBeVisible();
  const withoutRecovery = await nodes(page);
  await config.getByRole('button', { name: 'Add recovery allocation' }).click();
  await expect(config.getByText('Recovery allocation 1')).toBeVisible();
  await expect.poll(() => nodes(page)).toBeGreaterThan(withoutRecovery);
  await site.selectOption({ index: 1 });
  await expect(config.getByText('This site hosts recovery capacity for', { exact: false })).toBeVisible();
  await expect(page.getByTestId('field-vm')).toHaveValue('0');

  const results = await new AxeBuilder({ page }).include('[data-testid="config-panel"]').analyze();
  expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
});

test('multi-site Kubernetes and AI workloads use the same controls as the single-site designer', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spcd-v12', JSON.stringify({ services: ['Azure Local VMs', 'AKS'], vm: 0, k8s: false })));
  await page.goto('/');
  await page.getByTestId('enable-multisite').click();
  await openSection(page, 'workloads');
  const config = page.getByTestId('config-panel');
  await expect(page.getByTestId('node-site-primary/primary/plat.k8s')).toHaveCount(0);
  await expect(config.getByText('Kubernetes vCPU')).toHaveCount(0);
  await config.getByTestId('toggle-k8s').check();
  await expect(page.getByTestId('node-site-primary/primary/plat.k8s')).toBeVisible();
  await expect(config.getByText('Kubernetes vCPU')).toBeVisible();
  await expect(config.getByText('Persistent storage')).toBeVisible();
  await config.getByTestId('toggle-k8s').uncheck();
  await expect(page.getByTestId('node-site-primary/primary/plat.k8s')).toHaveCount(0);
  await config.getByTestId('field-vm').fill('10');
  await expect(page.getByTestId('node-site-primary/primary/plat.vms')).toBeVisible();
  await config.getByTestId('field-vm').fill('0');
  await expect(page.getByTestId('node-site-primary/primary/plat.vms')).toHaveCount(0);
  await openSection(page, 'services');
  await expect(config.getByTestId('svc-Azure Local VMs')).toHaveCount(0);
  await expect(config.getByTestId('svc-AKS')).toHaveCount(0);
  await openSection(page, 'ai');
  await expect(config.getByText('No AI', { exact: false })).toHaveCount(0);
  await config.getByRole('button', { name: 'Add AI workload', exact: true }).click();
  await expect(config.getByTestId('ai-RAG')).toBeVisible();
  await config.getByTestId('ai-RAG').check();
  await expect(config.getByTestId('field-gpu')).toBeVisible();
  await expect(config.getByTestId('gpu-plan')).toBeVisible();
  await config.getByRole('button', { name: 'Remove AI workload' }).click();
  await expect(config.getByTestId('ai-RAG')).toHaveCount(0);
});
