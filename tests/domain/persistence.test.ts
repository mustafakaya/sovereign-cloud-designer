import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { initial, sampleDesign, sanitizeDesign, designSchema } from '../../src/domain/design';
import { STORAGE_KEY, loadDesign, migrateLegacy, saveDesign } from '../../src/domain/persistence';
import { catalog } from '../../src/domain/catalog/services';
import { models } from '../../src/domain/catalog/models';
import { buildGraph } from '../../src/graph/build';

const memory = (data: Record<string, string> = {}) => ({
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
});

describe('design schema and persistence', () => {
  it('sample and initial designs satisfy the schema', () => {
    expect(designSchema.safeParse(initial).success).toBe(true);
    expect(designSchema.safeParse(sampleDesign).success).toBe(true);
  });

  it('keeps valid fields and drops invalid ones individually', () => {
    const d = sanitizeDesign({ vm: 250, topology: 'Mainframe', mode: 'Disconnected', cores: 99999, services: ['AKS'] });
    expect(d.vm).toBe(250);
    expect(d.mode).toBe('Disconnected');
    expect(d.topology).toBe(initial.topology);
    expect(d.cores).toBe(initial.cores);
    expect(d.services).toEqual(['AKS']);
  });

  it('round-trips through storage', () => {
    const store = memory();
    saveDesign({ ...initial, vm: 77 }, store);
    expect(loadDesign(store)?.vm).toBe(77);
  });

  it('preserves catalog configuration selection and defaults older designs without it', () => {
    const store = memory();
    saveDesign({ ...initial, catalogConfigurationId: 'configuration-1' }, store);
    expect(loadDesign(store)?.catalogConfigurationId).toBe('configuration-1');
    expect(sanitizeDesign({ oem: 'Dell', sku: 'AX-760', catalogId: 'legacy-id' })).toMatchObject({
      oem: 'Dell', sku: 'AX-760', catalogId: 'legacy-id', catalogConfigurationId: '',
    });
  });
  it('migrates old illustrative rates without turning them into disconnected quotes', () => {
    const old = sanitizeDesign({ mode: 'Disconnected', licenseRate: 10 });
    expect(old.licenseRate).toBeNull();
    expect(old.pricingMode).toBe('Published rates');
    expect(old.externalStorage).toBe(false);
    expect(sanitizeDesign({ licenseRate: 9 })).toMatchObject({ licenseRate: 9, pricingMode: 'Manual quote' });
    const store = memory();
    saveDesign({ ...initial, externalStorage: true, pricingMode: 'Manual quote', licenseRate: 10 }, store);
    expect(loadDesign(store)).toMatchObject({ externalStorage: true, pricingMode: 'Manual quote', licenseRate: 10 });
  });

  it('migrates a v11 saved design to the current schema', () => {
    const v11 = {
      project: 'Legacy', topology: 'Multi-rack', mode: 'Disconnected', tenancy: 'Shared logical', tenants: 6, dr: true, vm: 80, raw: 24, eff: 40,
      concurrency: 4, output: 300, seconds: 10, price: 12000, rate: 9, annual: 5000, years: 5,
      services: ['AKS on Azure Local', 'SQL Server', 'Not a service'], ai: ['RAG'], model: 'Whisper', modelCategory: 'Speech',
    };
    const d = loadDesign(memory({ 'spcd-v11': JSON.stringify(v11) }))!;
    expect(d).toMatchObject({ project: 'Legacy', topology: 'Multi-rack', tenantCount: 6, nodeRaw: 24, storageEfficiency: 40, concurrent: 4, outputTokens: 300, latency: 10, hardwarePerNode: 12000, licenseRate: 9, serviceAnnual: 5000, term: 5 });
    expect(d.services).toEqual(['AKS', 'SQL Server (IaaS)']);
    expect(d.model).toBe(initial.model);
    expect(d.speechModel).toBe('Whisper');
  });

  it('migrates a v7 saved design unchanged where names match', () => {
    const d = migrateLegacy({ vm: 15, topology: 'Rack-aware cluster', ahub: true, services: ['Azure Monitor'] });
    expect(d).toMatchObject({ vm: 15, topology: 'Rack-aware cluster', ahub: true, services: ['Azure Monitor'] });
  });

  it('prefers the current key and tolerates corrupted storage', () => {
    expect(loadDesign(memory({ [STORAGE_KEY]: JSON.stringify({ vm: 5 }), 'spcd-v11': JSON.stringify({ vm: 9 }) }))?.vm).toBe(5);
    expect(loadDesign(memory({ [STORAGE_KEY]: '{not json' }))).toBeNull();
  });
});

describe('catalogs', () => {
  it('every referenced Microsoft icon exists in public/icons', () => {
    const icons = new Set(catalog.map((s) => s.icon));
    const graph = buildGraph({ ...sampleDesign, mode: 'Connected', ai: ['RAG'] });
    const disc = buildGraph({ ...sampleDesign, mode: 'Disconnected' });
    for (const g of [graph, disc]) for (const n of g.nodes) if (n.icon) icons.add(n.icon);
    for (const icon of icons) expect(existsSync(`public/icons/${icon}`), icon).toBe(true);
  });

  it('models only claim facts that are verified', () => {
    for (const m of models) {
      if (m.support === 'Available') {
        expect(m.runtime).toBe('vLLM');
        expect(m.gpuMemoryGb).not.toBeNull();
        expect(m.availability).toBe('Listed in Foundry Local vLLM reference');
      } else {
        expect(m.support, m.name).toBe('Unknown');
        expect(m.runtime, m.name).toBe('Unknown');
        expect(m.gpuMemoryGb, m.name).toBeNull();
      }
    }
  });

  it('service labels are unique', () => {
    expect(new Set(catalog.map((s) => s.label)).size).toBe(catalog.length);
  });
});
