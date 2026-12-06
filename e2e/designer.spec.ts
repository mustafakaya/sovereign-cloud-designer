import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SAMPLE = {
  project: 'E2E sample', region: 'West Europe', connectivity: 'Private path', dataResidency: true, dr: true, vm: 120, k8s: true, k8sCpu: 48, k8sRam: 192, growth: 30, failureReserve: 1,
  tenancy: 'Dedicated per tenant', tenantCount: 3, oem: 'Dell',
  services: ['Azure Local VMs', 'AKS', 'Container Registry', 'SQL Server (IaaS)', 'Foundry Local', 'Defender for Cloud', 'Trusted Launch VMs'],
  ai: ['RAG', 'Agentic AI'],
};

async function open(page: Page, design?: object) {
  if (design) await page.addInitScript((d) => localStorage.setItem('spcd-v12', JSON.stringify(d)), design);
  await page.goto('/');
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.getByTestId('node-g.control')).toBeVisible();
}

async function section(page: Page, title: string) {
  const header = page.getByRole('button', { name: new RegExp(`^${title}`) }).first();
  if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
}

const node = (page: Page, id: string) => page.getByTestId(`node-${id}`);
const scale = (page: Page) =>
  page.evaluate(() => {
    const t = (document.querySelector('.react-flow__viewport') as HTMLElement).style.transform;
    return Number(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? 0);
  });

test.describe('single-viewport architecture', () => {
  test('keeps project name and Connectivity visible without sovereignty switches while Workloads starts collapsed', async ({ page }) => {
    await open(page);
    const connectivity = page.getByRole('button', { name: /^Connectivity/ });
    const workloads = page.getByRole('button', { name: /^Workloads/ });
    await expect(page.getByTestId('section-sovereignty')).toHaveCount(0);
    for (const key of ['dataResidency', 'operatorSovereignty', 'airGap', 'keyControl'])
      await expect(page.getByTestId(`toggle-${key}`)).toHaveCount(0);
    await expect(connectivity).toHaveAttribute('aria-expanded', 'true');
    await expect(workloads).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('field-project')).toBeVisible();
    await page.getByTestId('field-project').fill('Renamed project');
    await expect(page.getByTestId('project-name')).toHaveText('Renamed project');
    await expect(page.getByTestId('field-region')).toBeVisible();
    await workloads.click();
    await expect(page.getByTestId('field-vm')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('field-project')).toHaveValue('Renamed project');
    await expect(connectivity).toHaveAttribute('aria-expanded', 'true');
    await expect(workloads).toHaveAttribute('aria-expanded', 'false');
  });

  test('loads without console errors or failed requests', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
    await open(page, SAMPLE);
    await page.getByTestId('scenario-ai').click();
    await node(page, 'ai.runtime').click();
    expect(problems).toEqual([]);
  });

  for (const vp of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }]) {
    test(`overview fits ${vp.width}x${vp.height} without page scroll and stays legible`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page, SAMPLE);
      await page.waitForTimeout(300);
      const scroll = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: window.innerHeight, sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      expect(scroll.sh).toBeLessThanOrEqual(scroll.ih);
      expect(scroll.sw).toBeLessThanOrEqual(scroll.iw);
      expect(await scale(page)).toBeGreaterThanOrEqual(0.6);
      const canvas = (await page.getByTestId('canvas').boundingBox())!;
      for (const id of ['g.control', 'site.primary', 'site.secondary']) {
        const b = (await node(page, id).boundingBox())!;
        expect(b.x, id).toBeGreaterThanOrEqual(canvas.x - 1);
        expect(b.y, id).toBeGreaterThanOrEqual(canvas.y - 1);
        expect(b.x + b.width, id).toBeLessThanOrEqual(canvas.x + canvas.width + 1);
        expect(b.y + b.height, id).toBeLessThanOrEqual(canvas.y + canvas.height + 1);
      }
    });
  }
});

test.describe('reactive architecture', () => {
  test('Workloads alone controls VM and AKS presence despite legacy service selections', async ({ page }) => {
    await open(page, { vm: 0, k8s: false, services: ['Azure Local VMs', 'AKS'] });
    await section(page, 'Services');
    await expect(page.getByTestId('svc-Azure Local VMs')).toHaveCount(0);
    await expect(page.getByTestId('svc-AKS')).toHaveCount(0);
    await expect(node(page, 'plat.vms')).toHaveCount(0);
    await expect(node(page, 'plat.k8s')).toHaveCount(0);
    await section(page, 'Workloads');
    await page.getByTestId('field-vm').fill('10');
    await expect(node(page, 'plat.vms')).toBeVisible();
    await page.getByTestId('toggle-k8s').check();
    await expect(node(page, 'plat.k8s')).toBeVisible();
    await expect(page.getByTestId('field-k8sCpu')).toBeVisible();
    await page.getByTestId('toggle-k8s').uncheck();
    await page.getByTestId('field-vm').fill('0');
    await expect(node(page, 'plat.vms')).toHaveCount(0);
    await expect(node(page, 'plat.k8s')).toHaveCount(0);
    await page.reload();
    await expect(node(page, 'plat.vms')).toHaveCount(0);
    await expect(node(page, 'plat.k8s')).toHaveCount(0);
  });

  test('selecting RAG immediately introduces the RAG pipeline, unselecting removes it', async ({ page }) => {
    await open(page);
    await expect(node(page, 'rag.sources')).toHaveCount(0);
    await section(page, 'AI & GPU');
    await page.getByTestId('ai-RAG').check();
    for (const id of ['rag.sources', 'rag.ingest', 'rag.embed', 'rag.vector', 'rag.retrieve', 'ai.model', 'ai.runtime', 'phys.gpu']) await expect(node(page, id), id).toBeVisible();
    await expect(node(page, 'agent.orch')).toHaveCount(0);
    await page.getByTestId('ai-RAG').uncheck();
    await expect(node(page, 'rag.sources')).toHaveCount(0);
    await expect(node(page, 'g.ai')).toHaveCount(0);
  });

  test('agentic AI introduces orchestration and tools without the RAG pipeline', async ({ page }) => {
    await open(page);
    await section(page, 'AI & GPU');
    await page.getByTestId('ai-Agentic AI').check();
    await expect(node(page, 'agent.orch')).toBeVisible();
    await expect(node(page, 'agent.tools')).toBeVisible();
    await expect(node(page, 'rag.sources')).toHaveCount(0);
  });

  test('multi-tenancy introduces operator, zone, pool, slice and tenants with no second control plane', async ({ page }) => {
    await open(page);
    await section(page, 'Multi-tenancy');
    await page.getByTestId('field-tenancy').selectOption('Dedicated per tenant');
    for (const id of ['ten.operator', 'ten.zone', 'ten.pool', 'ten.slice', 'ten.tenants']) await expect(node(page, id), id).toBeVisible();
    await expect(page.locator('[data-kind="control-plane"]')).toHaveCount(1);
    await page.getByTestId('field-tenantCount').fill('5');
    await expect(node(page, 'ten.tenants')).toHaveAttribute('data-count', '5');
  });

  test('enabling DR introduces the secondary site and a labelled replication relationship', async ({ page }) => {
    await open(page);
    await expect(node(page, 'site.secondary')).toHaveCount(0);
    await section(page, 'BCDR');
    await page.getByTestId('toggle-dr').check();
    await expect(node(page, 'site.secondary')).toBeVisible();
    await expect(node(page, 'dr.nodes')).toBeVisible();
    await expect(page.getByTestId('edge-label-replication:site.primary>site.secondary')).toContainText('RPO 60');
    await page.getByTestId('field-rpo').fill('15');
    await expect(page.getByTestId('edge-label-replication:site.primary>site.secondary')).toContainText('RPO 15');
  });

  test('changing the OEM updates infrastructure details', async ({ page }) => {
    await open(page);
    await expect(node(page, 'g.physical')).toContainText('Reference node');
    await section(page, 'OEM');
    await page.getByTestId('field-oem').selectOption('Dell Technologies');
    await page.getByText('Manual model / catalog IDs', { exact: true }).click();
    await page.getByTestId('field-sku').fill('AX-760');
    await page.getByTestId('field-catalogId').fill('SOL-123');
    await expect(node(page, 'g.physical')).toContainText('Dell Technologies AX-760');
    await expect(page.getByTestId('oem-status')).toContainText('Not found');
  });

  test('changing workload demand recalculates node counts on the canvas and KPIs', async ({ page }) => {
    await open(page);
    await expect(node(page, 'phys.nodes')).toHaveAttribute('data-count', '1');
    await section(page, 'Workloads');
    await page.getByTestId('field-vm').fill('900');
    const big = Number(await node(page, 'phys.nodes').getAttribute('data-count'));
    expect(big).toBeGreaterThan(5);
    await expect(page.getByTestId('kpi-nodes')).toContainText(String(big));
    await page.getByTestId('field-vm').fill('40');
    expect(Number(await node(page, 'phys.nodes').getAttribute('data-count'))).toBeLessThan(big);
  });

  test('connected and disconnected modes show different management planes and keep Azure services out of the datacenter', async ({ page }) => {
    await open(page, SAMPLE);
    await expect(node(page, 'svc.azure-arc')).toBeVisible();
    await expect(node(page, 'svc.defender-for-cloud')).toBeVisible();
    await expect(node(page, 'ctrl.identity')).toHaveCount(0);
    await page.getByTestId('mode-Disconnected').click();
    await expect(node(page, 'ctrl.identity')).toBeVisible();
    await expect(node(page, 'ctrl.mgmt')).toBeVisible();
    await expect(node(page, 'svc.azure-arc')).toHaveCount(0);
    await expect(node(page, 'svc.defender-for-cloud')).toHaveCount(0);
    const dc = (await node(page, 'site.primary').boundingBox())!;
    const control = (await node(page, 'g.control').boundingBox())!;
    expect(control.x).toBeGreaterThan(dc.x);
    expect(control.y).toBeGreaterThan(dc.y);
    expect(control.x + control.width).toBeLessThan(dc.x + dc.width);
    expect(control.y + control.height).toBeLessThan(dc.y + dc.height);
    await expect(node(page, 'ctrl.local')).toBeVisible();
    await expect(node(page, 'ctrl.mgmt')).toHaveAttribute('data-count', '3');
    await page.getByTestId('scenario-security').click();
    await expect(page.getByTestId('edge-label-management:ctrl.local>ctrl.mgmt')).toContainText('Runs on');
    await node(page, 'ctrl.mgmt').click();
    await page.getByTestId('inspector').getByTestId('field-managementNodes').fill('5');
    await expect(node(page, 'ctrl.mgmt')).toHaveAttribute('data-count', '5');
  });

  test('the design panel can be hidden and shown again, and the choice is remembered', async ({ page }) => {
    await open(page, SAMPLE);
    await expect(page.getByTestId('config-panel')).toBeVisible();
    const before = (await page.getByTestId('canvas').boundingBox())!.width;
    await page.getByTestId('hide-left').click();
    await expect(page.getByTestId('config-panel')).toHaveCount(0);
    await expect(page.getByTestId('show-left')).toBeVisible();
    expect((await page.getByTestId('canvas').boundingBox())!.width).toBeGreaterThan(before + 200);
    await page.reload();
    await expect(page.getByTestId('config-panel')).toHaveCount(0);
    await page.getByTestId('show-left').click();
    await expect(page.getByTestId('config-panel')).toBeVisible();
    await page.getByTestId('toggle-left').click();
    await expect(page.getByTestId('config-panel')).toHaveCount(0);
  });

  test('Azure region and outbound connectivity options drive the connectivity layer', async ({ page }) => {
    await open(page);
    await section(page, 'Connectivity');
    await expect(page.locator('#region-select option')).toHaveCount(11);
    await expect(page.locator('#region-select optgroup')).toHaveCount(2);
    await expect(node(page, 'conn.region')).toContainText('not selected');
    await page.getByTestId('field-region').selectOption('West Europe');
    await expect(node(page, 'conn.region')).toContainText('West Europe');
    await expect(node(page, 'conn.region')).toContainText('Azure public');

    await page.getByTestId('field-connectivity').selectOption('Private path');
    await expect(node(page, 'conn.firewall')).toBeVisible();
    await expect(node(page, 'conn.transport')).toContainText('ExpressRoute');
    await page.getByTestId('field-privateTransport').selectOption('Site-to-site VPN');
    await expect(node(page, 'conn.transport')).toContainText('Site-to-site VPN');

    await page.getByTestId('field-connectivity').selectOption('Direct outbound');
    await expect(node(page, 'conn.arcgw')).toHaveCount(0);
    await expect(node(page, 'conn.transport')).toContainText('Public internet');
    await expect(page.getByTestId('connectivity-facts')).toContainText('More than 100 FQDNs');

    await page.getByTestId('mode-Disconnected').click();
    await expect(node(page, 'g.connectivity')).toHaveCount(0);
    await expect(page.getByTestId('field-region')).toHaveCount(0);
  });

  test('a multi-rack design in an unlisted region is a blocker with a one-click fix', async ({ page }) => {
    await open(page, { ...SAMPLE, topology: 'Multi-rack', region: 'West Europe', vm: 400 });
    await page.getByTestId('findings-button').click();
    await expect(page.getByTestId('findings-popover')).toContainText('West Europe is not a listed multi-rack control-plane region');
    await section(page, 'Connectivity');
    await page.getByRole('button', { name: 'Use East US' }).click();
    await expect(page.getByTestId('findings-popover')).not.toContainText('not a listed multi-rack');
  });

  test('state persists across reloads', async ({ page }) => {
    await open(page);
    await section(page, 'Workloads');
    await page.getByTestId('field-vm').fill('321');
    await page.reload();
    await expect(node(page, 'g.control')).toBeVisible();
    await section(page, 'Workloads');
    await expect(page.getByTestId('field-vm')).toHaveValue('321');
  });
});

test.describe('topologies', () => {
  const cases: [string, string[], string[]][] = [
    ['Hyperconverged', ['phys.cluster', 'phys.s2d'], ['phys.rackA', 'san.array', 'net.agg']],
    ['Rack-aware cluster', ['phys.rackA', 'phys.rackB'], ['phys.s2d', 'san.array', 'net.agg']],
    ['Disaggregated', ['cmp.nodes', 'san.array', 'san.fabric'], ['phys.s2d', 'phys.rackA', 'net.agg']],
    ['Multi-rack', ['phys.netrack', 'net.agg', 'phys.rack1', 'phys.rack2', 'phys.rack3'], ['phys.s2d', 'phys.rackA']],
  ];
  for (const [topology, present, absent] of cases) {
    test(`${topology} renders its own layout`, async ({ page }) => {
      await open(page, { ...SAMPLE, topology, ai: [], dr: false, tenancy: 'Single tenant' });
      for (const id of present) await expect(node(page, id), id).toBeVisible();
      for (const id of absent) await expect(node(page, id), id).toHaveCount(0);
    });
  }
});

test.describe('scenarios', () => {
  test('scenario selection highlights relevant components, dims the rest, preserves state and restores Overview', async ({ page }) => {
    await open(page, SAMPLE);
    const count = await page.getByTestId('canvas').getAttribute('data-node-count');
    await page.getByTestId('scenario-ai').click();
    await expect(node(page, 'rag.embed')).toHaveAttribute('data-emphasis', 'focus');
    await expect(node(page, 'phys.gpu')).toHaveAttribute('data-emphasis', 'focus');
    await expect(node(page, 'g.tenancy')).toHaveAttribute('data-emphasis', 'dim');
    await expect(page.getByTestId('canvas')).toHaveAttribute('data-node-count', count!);
    await expect(page.locator('.react-flow__edge .flow-edge.animated').first()).toBeAttached();

    await page.getByTestId('scenario-tenancy').click();
    await expect(node(page, 'ten.pool')).toHaveAttribute('data-emphasis', 'focus');
    await expect(node(page, 'g.ai')).toHaveAttribute('data-emphasis', 'dim');

    await page.getByTestId('scenario-dr').click();
    await expect(node(page, 'dr.nodes')).toHaveAttribute('data-emphasis', 'focus');

    await page.getByTestId('scenario-overview').click();
    await expect(page.getByTestId('canvas')).toHaveAttribute('data-node-count', count!);
    for (const id of ['g.ai', 'g.tenancy', 'dr.nodes', 'phys.nodes']) await expect(node(page, id), id).toHaveAttribute('data-emphasis', 'normal');
  });

  test('a scenario whose feature is off explains how to enable it', async ({ page }) => {
    await open(page);
    await page.getByTestId('scenario-dr').click();
    await expect(page.getByTestId('scenario-empty')).toContainText('Disaster recovery is off');
    await page.getByTestId('scenario-enable').click();
    await expect(node(page, 'site.secondary')).toBeVisible();
    await expect(page.getByTestId('scenario-empty')).toHaveCount(0);
  });

  test('layers can be collapsed and expanded without losing relationships', async ({ page }) => {
    await open(page, SAMPLE);
    await page.getByTestId('toggle-g.ai').click();
    await expect(node(page, 'rag.embed')).toHaveCount(0);
    await expect(node(page, 'g.ai')).toBeVisible();
    await page.getByTestId('toggle-g.platform').click();
    await expect(page.locator('[data-testid="rf__edge-management:g.connectivity>plat.instance"]')).toBeAttached();
    await page.getByTestId('toggle-g.ai').click();
    await expect(node(page, 'rag.embed')).toBeVisible();
  });
});

test.describe('inspector and relationships', () => {
  test('selecting a component opens the inspector with configuration, sizing, supportability and dependencies', async ({ page }) => {
    await open(page, SAMPLE);
    await expect(page.getByTestId('inspector')).toHaveCount(0);
    await page.getByTestId('scenario-infrastructure').click();
    await node(page, 'phys.nodes').click();
    const insp = page.getByTestId('inspector');
    await expect(insp).toBeVisible();
    await expect(page.getByTestId('inspector-title')).toContainText('Compute + storage nodes');
    for (const id of ['insp-config', 'insp-sizing', 'insp-support', 'insp-deps']) await expect(insp.getByTestId(id), id).toBeVisible();
    const before = await page.getByTestId('kpi-cores').innerText();
    await insp.getByTestId('field-cores').fill('96');
    await expect(page.getByTestId('kpi-cores')).not.toHaveText(before);
    await page.getByTestId('inspector-close').click();
    await expect(page.getByTestId('inspector')).toHaveCount(0);
  });

  test('AI model inspector shows model facts and unknown supportability stays unknown', async ({ page }) => {
    await open(page, { ...SAMPLE, ai: ['Agentic AI'], modelCategory: 'LLM', model: 'DeepSeek-V3.2' });
    await node(page, 'ai.model').click();
    const insp = page.getByTestId('inspector');
    await expect(insp).toContainText('Parameters');
    await expect(insp).toContainText('Unknown');
    await expect(insp.getByTestId('insp-support').getByTestId('support-pill').first()).toHaveText('Unknown');
  });

  test('selecting a flow from the legend highlights its relationships and lists them in the inspector', async ({ page }) => {
    await open(page, SAMPLE);
    await page.getByRole('button', { name: /^Flows/ }).click();
    await page.getByTestId('flow-replication').click();
    await expect(page.getByTestId('inspector')).toContainText('Disaster recovery');
    await expect(page.locator('.react-flow__edge .flow-edge.em-active.animated')).toHaveCount(1);
  });

  test('the DR connection can be inspected and edited', async ({ page }) => {
    await open(page, SAMPLE);
    await page.getByRole('button', { name: /^Flows/ }).click();
    await page.getByTestId('flow-replication').click();
    await page.getByTestId('inspector').getByRole('button', { name: /Primary sovereign datacenter/ }).click();
    await expect(page.getByTestId('inspector')).toContainText('Replication method');
    await page.getByTestId('inspector').getByTestId('field-bandwidth').fill('25');
    await expect(page.getByTestId('inspector').getByTestId('field-bandwidth')).toHaveValue('25');
  });

  test('Escape clears the selection', async ({ page }) => {
    await open(page, SAMPLE);
    await node(page, 'ai.runtime').click();
    await expect(page.getByTestId('inspector')).toBeVisible();
    await page.getByTestId('canvas').press('Escape');
    await expect(page.getByTestId('inspector')).toHaveCount(0);
  });
});

test.describe('engineering functionality is preserved', () => {
  test('commercial host pricing follows topology and the external-storage attachment', async ({ page }) => {
    await open(page);
    await section(page, 'Commercial model');
    const pricing = page.getByTestId('host-pricing');
    await expect(pricing).toContainText('L1');
    await expect(pricing).toContainText('$10.00');
    await page.getByTestId('toggle-ahub').check();
    await expect(page.getByTestId('kpi-tco')).toContainText('$0');
    await section(page, 'Infrastructure');
    await page.getByTestId('toggle-externalStorage').check();
    await expect(node(page, 'san.array')).toBeVisible();
    await expect(node(page, 'phys.s2d')).toBeVisible();
    await expect(pricing).toContainText('L2');
    await expect(pricing).toContainText('$20.10');
    await expect(page.getByTestId('toggle-ahub')).toBeDisabled();
    await expect(page.getByTestId('kpi-tco')).toContainText('$46,310');
    await page.getByTestId('field-pricePath').selectOption('OEM purchase');
    await expect(pricing).toContainText('$10.00');
    await page.getByTestId('field-pricePath').selectOption('Microsoft purchase');
    await page.getByTestId('field-topology').selectOption('Disaggregated');
    await expect(node(page, 'phys.s2d')).toHaveCount(0);
    await expect(pricing).toContainText('$20.10');
    await page.getByTestId('field-topology').selectOption('Multi-rack');
    await expect(pricing).toContainText('$20.10');
    await page.getByTestId('field-topology').selectOption('Hyperconverged');
    await page.getByTestId('toggle-externalStorage').uncheck();
    await expect(node(page, 'san.array')).toHaveCount(0);
    await expect(pricing).toContainText('L1');
    await expect(pricing).toContainText('Azure Hybrid Benefit');
  });

  test('disconnected pricing stays unquoted until a manual host rate is entered', async ({ page }) => {
    await open(page, { mode: 'Disconnected' });
    await section(page, 'Commercial model');
    await expect(page.getByTestId('host-pricing')).toContainText('L3');
    await expect(page.getByTestId('pricing-contact')).toContainText('Contact your account representative');
    await expect(page.getByTestId('kpi-tco')).toContainText('Quote required');
    const rate = page.getByTestId('field-licenseRate');
    await expect(rate).toHaveValue('');
    await rate.fill('12.5');
    await expect(page.getByTestId('host-pricing')).toContainText('$12.50');
    await expect(page.getByTestId('kpi-tco')).toContainText('$115,200');
    await page.getByTestId('open-summary').click();
    await expect(page.getByTestId('summary')).toContainText('Host tier: L3');
    await expect(page.getByTestId('summary')).toContainText('$12.50/physical core/month');
    await page.getByTestId('summary-close').click();
    await rate.fill('');
    await rate.blur();
    await expect(page.getByTestId('kpi-tco')).toContainText('Quote required');
    await page.reload();
    await section(page, 'Commercial model');
    await expect(page.getByTestId('field-licenseRate')).toHaveValue('');
    await expect(page.getByTestId('kpi-tco')).toContainText('Quote required');
  });

  test('validation findings flag unavailable services and Azure Monitor in disconnected mode', async ({ page }) => {
    await open(page, { ...SAMPLE, mode: 'Disconnected', services: ['Azure Monitor', 'Defender for Cloud'] });
    await page.getByTestId('findings-button').click();
    const pop = page.getByTestId('findings-popover');
    await expect(node(page, 'svc.defender-for-cloud')).toHaveCount(0);
    await expect(pop).toContainText('Azure Monitor is not available for disconnected operations');
    await expect(pop).toContainText('Defender for Cloud is not available in disconnected mode');
  });

  test('service availability matrix disables unavailable services', async ({ page }) => {
    await open(page, { mode: 'Disconnected' });
    await section(page, 'Services');
    await expect(page.getByTestId('svc-Azure Virtual Desktop')).toBeDisabled();
    await expect(page.getByTestId('svc-Azure Local VMs')).toHaveCount(0);
    await expect(page.getByTestId('svc-AKS')).toHaveCount(0);
    await section(page, 'Workloads');
    await expect(page.getByTestId('field-vm')).toBeEnabled();
    await expect(page.getByTestId('toggle-k8s')).toBeEnabled();
  });

  test('GPU sizing, commercial totals and the solution summary stay available', async ({ page }) => {
    await open(page, { ...SAMPLE, hardwarePerNode: 40000, gpuPerUnit: 3000 });
    await expect(page.getByTestId('kpi-gpu')).toBeVisible();
    await page.getByTestId('open-summary').click();
    const summary = page.getByTestId('summary');
    await expect(summary).toContainText('Commercial estimate');
    await expect(summary).toContainText('GPU');
    await expect(summary).toContainText('3-year TCO');
    await page.getByTestId('summary-close').click();
    await section(page, 'AI & GPU');
    await expect(page.getByTestId('gpu-plan')).toContainText('GPU');
    await expect(page.getByTestId('model-facts')).toContainText('Supportability');
  });

  test('a GPU without a benchmark leaves the quantity unverified until a manual count is entered', async ({ page }) => {
    await open(page, { ...SAMPLE, gpu: 'NVIDIA B300', gpuPerNode: 4 });
    await expect(page.getByTestId('kpi-gpu')).toContainText('TBD');
    await expect(node(page, 'phys.gpu')).toHaveAttribute('data-count', 'unknown');
    await expect(node(page, 'phys.gpu').getByTestId('stack-count')).toHaveText('?');
    await section(page, 'AI & GPU');
    await page.getByTestId('field-gpuManual').fill('8');
    await expect(page.getByTestId('kpi-gpu')).toContainText('8');
    await expect(node(page, 'phys.gpu')).toHaveAttribute('data-count', '8');
    await expect(page.getByTestId('gpu-plan')).toContainText('Manual count of 8');
    await node(page, 'phys.gpu').click();
    await page.getByTestId('inspector').getByTestId('field-gpuManual').fill('12');
    await expect(page.getByTestId('kpi-gpu')).toContainText('12');
    await page.getByTestId('findings-button').click();
    await expect(page.getByTestId('findings-popover')).toContainText('manual entry without a published benchmark');
  });

  test('Microsoft architecture icons are used for Azure services', async ({ page }) => {
    await open(page, SAMPLE);
    const src = await node(page, 'svc.azure-arc').locator('img').getAttribute('src');
    expect(src).toMatch(/icons\/azure-arc\.svg$/);
    const res = await page.request.get(new URL(src!, page.url()).toString());
    expect(res.ok()).toBe(true);
  });
});

test.describe('component explanations and Azure region placement', () => {
  test('About explains component purpose separately from supportability', async ({ page }) => {
    await open(page, SAMPLE);
    for (const [id, text] of [
      ['svc.azure-policy', 'Evaluates resources against organizational rules'],
      ['phys.s2d', 'pools local disks'],
      ['rag.retrieve', 'grounding context'],
      ['phys.gpu', 'accelerate supported AI workloads'],
    ]) {
      await node(page, id).click();
      await expect(page.getByTestId('insp-about')).toContainText(text);
      await expect(page.getByTestId('insp-support')).toBeVisible();
      await page.getByTestId('inspector-close').click();
    }
    await page.getByTestId('mode-Disconnected').click();
    await node(page, 'ctrl.local').click();
    await expect(page.getByTestId('insp-about')).toContainText('runs on dedicated management nodes');
  });

  test('the selected region fits inside the Azure management plane in overview and security', async ({ page }) => {
    await open(page, SAMPLE);
    await expect(node(page, 'g.control')).toContainText('West Europe');
    await expect(node(page, 'conn.region')).toContainText('West Europe');
    for (const scenario of ['overview', 'security']) {
      await page.getByTestId(`scenario-${scenario}`).click();
      await page.getByTestId('fit').click();
      await expect.poll(async () => {
        const control = (await node(page, 'g.control').boundingBox())!;
        const region = (await node(page, 'conn.region').boundingBox())!;
        return region.x >= control.x && region.y > control.y
          && region.x + region.width <= control.x + control.width
          && region.y + region.height <= control.y + control.height;
      }).toBe(true);
      const titleFits = await node(page, 'g.control').locator('.group-title').evaluate((el) => el.scrollWidth <= el.clientWidth);
      expect(titleFits).toBe(true);
    }
    await section(page, 'Connectivity');
    await page.getByTestId('field-region').selectOption('US Gov Virginia');
    await expect(node(page, 'g.control')).toContainText('US Gov Virginia');
    await expect(node(page, 'conn.region')).toContainText('US Gov Virginia');
    await page.getByTestId('mode-Disconnected').click();
    await expect(node(page, 'conn.region')).toHaveCount(0);
    await expect(node(page, 'g.control')).not.toContainText('US Gov Virginia');
  });
});

test.describe('input explanations', () => {
  test('storage efficiency help works in the inspector without changing its input', async ({ page }) => {
    await open(page);
    await node(page, 'phys.s2d').click();
    const inspector = page.getByTestId('inspector');
    const efficiency = inspector.getByRole('spinbutton', { name: 'Efficiency (%)', exact: true });
    const help = inspector.getByRole('button', { name: 'Help for Efficiency', exact: true });
    await expect(efficiency).toHaveValue('50');
    await help.focus();
    await help.press('Enter');
    const bubble = page.getByRole('dialog', { name: 'Efficiency explanation', exact: true });
    await expect(bubble).toContainText('after mirroring, parity or other protection overhead');
    await expect(bubble).toContainText('26.7 TB raw');
    await expect(bubble).toHaveCSS('opacity', '1');
    const results = await new AxeBuilder({ page }).include('.field-help-surface').analyze();
    expect(results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await expect(efficiency).toHaveValue('50');
    await bubble.getByRole('button', { name: 'Close explanation' }).click();
    await expect(bubble).toHaveCount(0);
    await help.click();
    await page.keyboard.press('Escape');
    await expect(bubble).toHaveCount(0);
    await expect(help).toBeFocused();
    await expect(inspector).toBeVisible();
  });

  test('GPU demand help explains selection and margins and leaves unsupported sizing unverified', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, { ...SAMPLE, gpu: 'NVIDIA B200' });
    await section(page, 'AI & GPU');
    const cases = [
      ['GPU', 'exact OEM server'],
      ['Peak concurrency', 'not total registered users'],
      ['Output tokens', 'not necessarily a word'],
      ['Target seconds', '200 tokens/s'],
      ['GPU headroom', '80% of measured throughput'],
      ['Spare replicas', 'One spare adds one GPU'],
    ] as const;
    for (const [label, explanation] of cases) {
      await page.getByTestId('config-panel').getByRole('button', { name: `Help for ${label}`, exact: true }).click();
      const bubble = page.getByRole('dialog', { name: `${label} explanation`, exact: true });
      await expect(bubble).toContainText(explanation);
      const box = (await bubble.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(1440);
      await page.getByRole('heading', { name: 'Sovereign Private Cloud Designer', exact: true }).click();
      await expect(bubble).toHaveCount(0);
    }
    await expect(page.getByTestId('field-gpu')).toHaveValue('NVIDIA B200');
    await expect(page.getByTestId('gpu-plan')).toContainText('GPU quantity unverified');
    await expect(node(page, 'phys.gpu')).toHaveAttribute('data-count', 'unknown');
  });
});

test.describe('accessibility', () => {
  test('outline view exposes the same architecture to keyboard and screen readers', async ({ page }) => {
    await open(page, SAMPLE);
    await page.getByTestId('outline-toggle').click();
    await expect(page.getByRole('navigation', { name: 'Architecture outline' })).toBeVisible();
    await page.getByTestId('outline-ai.runtime').click();
    await expect(page.getByTestId('inspector')).toBeVisible();
  });

  test('no serious or critical axe violations in the application chrome', async ({ page }) => {
    await open(page, SAMPLE);
    await section(page, 'AI & GPU');
    const results = await new AxeBuilder({ page }).exclude('.react-flow').analyze();
    const bad = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
  });
});
