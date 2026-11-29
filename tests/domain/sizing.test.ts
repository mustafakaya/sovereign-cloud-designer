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

describe('sizing parity with the previous engine', () => {
  const keys = ['cpu', 'memory', 'storage', 'rawNeeded', 'cpuNodes', 'memNodes', 'storageNodes', 'nodes', 'clusters', 'racks', 'drNodes', 'mgmt', 'totalCores', 'requiredTps', 'benchmarkTps', 'gpuReplicas', 'gpuCount', 'monthlyBase', 'hardware', 'annual', 'tco', 'effectiveEfficiency'] as const;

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

  it('keeps every legacy validation finding text', () => {
    for (const overrides of cases.slice(0, 120)) {
      const d: Design = { ...initial, ...overrides };
      const now = findings(d).map((f) => f.text);
      for (const f of legacyFindings(d as never)) {
        // The legacy catalog marked the unverified-catalog state with the same incomplete-OEM text.
        expect(now, f.text).toContain(f.text);
      }
    }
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
