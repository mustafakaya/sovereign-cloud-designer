import { describe, expect, it } from 'vitest';
import { initial, sampleDesign, type Design } from '../../src/domain/design';
import { calculate } from '../../src/domain/sizing';
import { findings } from '../../src/domain/validation';
import { calculate as legacyCalculate, findings as legacyFindings } from '../fixtures/legacy-engine';

type Overrides = Partial<Design>;

function grid(): Overrides[] {
  const out: Overrides[] = [];
  for (const topology of ['Hyperconverged', 'Rack-aware cluster', 'Disaggregated', 'Multi-rack'] as const)
    for (const mode of ['Connected', 'Disconnected'] as const)
      for (const vm of [0, 40, 600])
        for (const k8s of [false, true])
          for (const dr of [false, true])
            out.push({ topology, mode, vm, k8s, k8sCpu: k8s ? 48 : 0, k8sRam: k8s ? 192 : 0, dr, drStrategy: dr && vm > 40 ? 'Full capacity' : 'Warm standby', failureReserve: vm ? 1 : 0, hardwarePerNode: 30000, gpuPerUnit: 4000, supportAnnual: 1000, energyAnnual: 500 });
  return out;
}

const aiGrid: Overrides[] = [];
for (const model of ['Phi-4-mini-instruct', 'Phi-3.5-mini-instruct', 'Not benchmarked'])
  for (const gpu of ['NVIDIA A10', 'NVIDIA L4'])
    for (const concurrent of [1, 3, 8, 12])
      aiGrid.push({ ai: ['RAG'], model, gpu, concurrent, outputTokens: 400, latency: 15, gpuHeadroom: 25, gpuReserve: 2, gpuPerUnit: 5000 });
aiGrid.push({ ai: [] });

const priceGrid: Overrides[] = [
  { pricePath: 'OEM purchase' },
  { pricePath: 'Microsoft purchase', ahub: true, discount: 15, licenseRate: 12.5, term: 5 },
  { ahub: true, mode: 'Disconnected', managementNodes: 5 },
];

describe('infrastructure and GPU sizing parity with the previous engine', () => {
  const keys = ['cpu', 'memory', 'storage', 'rawNeeded', 'cpuNodes', 'memNodes', 'storageNodes', 'nodes', 'clusters', 'racks', 'drNodes', 'mgmt', 'totalCores', 'requiredTps', 'benchmarkTps', 'gpuReplicas', 'gpuCount', 'hardware', 'effectiveEfficiency'] as const;

  const cases = [...grid(), ...aiGrid, ...priceGrid, { ...sampleDesign, ai: ['RAG'] as Design['ai'] }];
  it.each(cases.map((c, i) => [i, c] as const))('case %i matches legacy calculate()', (_i, overrides) => {
    const d: Design = { ...initial, ...overrides };
    const now = calculate(d) as unknown as Record<string, unknown>;
    const old = legacyCalculate(d as never) as unknown as Record<string, unknown>;
    for (const k of keys) {
      if (k === 'benchmarkTps' && !d.ai.length) continue; // legacy reported a benchmark even with no AI selected
      if (old[k] === null) expect(now[k], k).toBeNull();
      else expect(now[k], k).toBeCloseTo(old[k] as number, 9);
    }
  });

  it('keeps legacy non-commercial validation finding text', () => {
    for (const overrides of cases.slice(0, 120)) {
      const d: Design = { ...initial, ...overrides };
      const now = findings(d).map((f) => f.text);
      for (const f of legacyFindings(d as never)) {
        if (f.text.startsWith('OEM purchase path')) continue;
        // The legacy catalog marked the unverified-catalog state with the same incomplete-OEM text.
        expect(now, f.text).toContain(f.text);
      }
    }
  });
});

describe('Azure Local host pricing', () => {
  it.each([
    [{}, 'L1', 10],
    [{ topology: 'Multi-rack' }, 'L2', 20.1],
    [{ topology: 'Disaggregated' }, 'L2', 20.1],
    [{ externalStorage: true }, 'L2', 20.1],
  ] as const)('selects the published tier and rate for %j', (overrides, tier, rate) => {
    const c = calculate({ ...initial, ...overrides });
    expect(c.hostPricing).toMatchObject({ tier, rate, source: 'Published USD rate' });
    expect(c.monthlyBase).toBeCloseTo(c.totalCores * rate);
    expect(c.tco).toBeCloseTo(c.totalCores * rate * 12 * initial.term);
  });

  it('does not change host rates when the outbound connectivity path changes', () => {
    const c = calculate({ ...initial, connectivity: 'Private path', privateTransport: 'Site-to-site VPN' });
    expect(c.hostPricing.rate).toBe(10);
    expect(c.monthlyBase).toBe(calculate(initial).monthlyBase);
  });

  it('requires an explicit disconnected quote and keeps unknown totals unknown', () => {
    const design: Design = { ...initial, mode: 'Disconnected', hardwarePerNode: 1000, supportAnnual: 100 };
    const unknown = calculate(design);
    expect(unknown.hostPricing).toMatchObject({ tier: 'L3', rate: null, manualRequired: true, source: 'Quote required' });
    expect(unknown.monthlyBase).toBeNull();
    expect(unknown.annual).toBeNull();
    expect(unknown.tco).toBeNull();
    expect(unknown.knownTco).toBe(4300);
    const quoted = calculate({ ...design, licenseRate: 12.5, discount: 20 });
    expect(quoted.monthlyBase).toBe(2560);
    expect(quoted.tco).toBe(4300 + 2560 * 12 * 3);
    const waived = calculate({ ...design, licenseRate: 0 });
    expect(waived.monthlyBase).toBe(0);
    expect(waived.tco).toBe(4300);
  });

  it('only waives host fees with Azure Hybrid Benefit for eligible L1', () => {
    expect(calculate({ ...initial, ahub: true }).monthlyBase).toBe(0);
    for (const overrides of [{ externalStorage: true }, { topology: 'Disaggregated' }, { topology: 'Multi-rack' }] as const) {
      const c = calculate({ ...initial, ...overrides, ahub: true });
      expect(c.hostPricing.ahbEligible).toBe(false);
      expect(c.monthlyBase).toBeCloseTo(c.totalCores * 20.1);
    }
    expect(calculate({ ...initial, mode: 'Disconnected', ahub: true, licenseRate: 5 }).monthlyBase).toBe(256 * 5);
  });

  it('applies the OEM external-storage fee without guessing other OEM L2 agreements', () => {
    expect(calculate({ ...initial, pricePath: 'OEM purchase' }).monthlyBase).toBe(0);
    const external = calculate({ ...initial, externalStorage: true, pricePath: 'OEM purchase' });
    expect(external.hostPricing).toMatchObject({ tier: 'L2', rate: 10, source: 'OEM licence' });
    expect(external.monthlyBase).toBe(external.totalCores * 10);
    expect(calculate({ ...initial, topology: 'Multi-rack', pricePath: 'OEM purchase' }).tco).toBeNull();
  });

  it('uses connected manual quotes only when explicitly selected', () => {
    expect(calculate({ ...initial, licenseRate: 7 }).hostPricing.rate).toBe(10);
    const c = calculate({ ...initial, pricingMode: 'Manual quote', licenseRate: 7, discount: 10 });
    expect(c.hostPricing.source).toBe('Manual quote');
    expect(c.monthlyBase).toBeCloseTo(64 * 7 * 0.9);
    expect(calculate({ ...initial, pricingMode: 'Manual quote' }).tco).toBeNull();
  });

  it('does not assume a published fee for an unclassified rack-aware design', () => {
    const c = calculate({ ...initial, topology: 'Rack-aware cluster' });
    expect(c.hostPricing).toMatchObject({ tier: null, manualRequired: true });
    expect(c.tco).toBeNull();
    expect(findings({ ...initial, topology: 'Rack-aware cluster' }).some((f) => f.scope === 'commercial' && f.text.includes('unquoted'))).toBe(true);
  });
});

describe('sizing behaviour', () => {
  it('starts from a single reference node with no demand', () => {
    const c = calculate(initial);
    expect(c.nodes).toBe(1);
    expect(c.drNodes).toBe(0);
    expect(c.gpuCount).toBe(0);
  });

  it('increases the node count when workload demand increases', () => {
    const small = calculate({ ...initial, vm: 50 });
    const large = calculate({ ...initial, vm: 800 });
    expect(large.nodes).toBeGreaterThan(small.nodes);
  });

  it('adds benchmark-based GPU sizing for newly loaded published benchmarks', () => {
    const c = calculate({ ...initial, ai: ['RAG'], model: 'gpt-oss-20b', concurrent: 4 });
    expect(c.status).toBe('Benchmarked reference');
    expect(c.gpuCount).not.toBeNull();
  });

  it('never asserts a GPU quantity without a benchmark', () => {
    expect(calculate({ ...initial, ai: ['RAG'], gpu: 'NVIDIA H100' }).gpuCount).toBeNull();
    expect(calculate({ ...initial, ai: ['RAG'], concurrent: 40 }).gpuCount).toBeNull();
  });

  it('lets a manual GPU count override or supply the quantity', () => {
    const none = calculate({ ...initial, ai: ['RAG'], gpu: 'NVIDIA B300', gpuPerNode: 4, gpuPerUnit: 1000 });
    expect(none.gpuCount).toBeNull();
    const manual = calculate({ ...initial, ai: ['RAG'], gpu: 'NVIDIA B300', gpuPerNode: 4, gpuPerUnit: 1000, gpuManual: 10 });
    expect(manual).toMatchObject({ gpuCount: 10, gpuNodes: 3, status: 'Manual count', estimate: null });
    expect(manual.hardware).toBe(10 * 1000 + manual.nodes * 0);
    const over = calculate({ ...initial, ai: ['RAG'], gpuManual: 20 });
    expect(over.gpuCount).toBe(20);
    expect(over.estimate).not.toBeNull();
    expect(calculate({ ...initial, gpuManual: 5 }).gpuCount).toBe(0);
  });
});
