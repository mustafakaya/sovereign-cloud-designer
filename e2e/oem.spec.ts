import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { oemCatalog } from '../src/domain/catalog/oem';

const platform = oemCatalog.platforms.find((p) => p.manufacturer === 'Dell Technologies' && p.configurations.length > 0)!;
const configuration = platform.configurations[0];

test('catalog search selects exact model/configuration, persists IDs, and keeps certification separate', async ({ page }) => {
  const catalogRequests: string[] = [];
  page.on('request', (r) => { if (r.url().includes('azurelocalsolutions.azure.microsoft.com')) catalogRequests.push(r.url()); });
  await page.goto('/');
  await page.getByRole('button', { name: /^OEM/ }).click();
  const config = page.getByTestId('config-panel');
  await config.getByTestId('field-oem').selectOption(platform.manufacturer);
  await config.getByTestId('oem-search').fill(platform.model);
  await config.getByTestId('oem-model').selectOption(platform.id);
  await expect(config.getByTestId('oem-status')).toContainText('Select a configuration');
  await config.getByTestId('oem-configuration').selectOption(configuration.id);
  await expect(config.getByTestId('oem-status')).toContainText('Catalog matched');
  await expect(config.getByTestId('oem-status')).toContainText('not certification');
  await expect(config.getByRole('link', { name: 'Open official catalog entry' })).toHaveAttribute('href', `https://azurelocalsolutions.azure.microsoft.com/#/catalog/details/${platform.id}`);
  await page.getByTestId('mode-Disconnected').click();
  await expect(config.getByTestId('oem-capabilities')).toContainText('Dedicated management cluster role');
  await expect(config.getByTestId('oem-checked')).toBeVisible();
  const results = await new AxeBuilder({ page }).include('[data-testid="config-panel"]').analyze();
  expect(results.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => v.id)).toEqual([]);
  await page.reload();
  await page.getByRole('button', { name: /^OEM/ }).click();
  await expect(config.getByTestId('oem-model')).toHaveValue(platform.id);
  await expect(config.getByTestId('oem-configuration')).toHaveValue(configuration.id);
  await config.getByTestId('field-oem').selectOption('Not selected');
  await expect(config.getByTestId('oem-configuration')).toBeDisabled();
  await expect(config.getByTestId('oem-status')).toContainText('Incomplete');
  expect(catalogRequests).toEqual([]);
});

test('catalog selections are site-scoped and shared with the component inspector', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('enable-multisite').click();
  const config = page.getByTestId('config-panel');
  await config.getByRole('button', { name: /^OEM/ }).click();
  await config.getByTestId('field-oem').selectOption(platform.manufacturer);
  await config.getByTestId('oem-model').selectOption(platform.id);
  await config.getByTestId('oem-configuration').selectOption(configuration.id);
  await config.getByText('Manage sites', { exact: true }).click();
  await config.getByRole('button', { name: 'Add site', exact: true }).click();
  await config.getByTestId('field-oem').selectOption('Not selected');
  await config.getByTestId('site-select').selectOption('site-primary');
  await expect(config.getByTestId('oem-configuration')).toHaveValue(configuration.id);
  await page.getByTestId('node-site-primary/primary/phys.nodes').click();
  const inspector = page.getByTestId('inspector');
  await expect(inspector.getByTestId('oem-model')).toHaveValue(platform.id);
  await expect(inspector.getByTestId('oem-configuration')).toHaveValue(configuration.id);
});
