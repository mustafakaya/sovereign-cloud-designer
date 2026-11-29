import type { Design } from './design';
import { benchmarks } from './catalog/models';
import { hostPricing, type HostPricing } from './pricing';

export interface InfraSizing {
  cpu: number;
  memory: number;
  storage: number;
  rawNeeded: number;
  cpuNodes: number;
  memNodes: number;
  storageNodes: number;
  nodes: number;
  clusters: number;
  racks: number;
  drNodes: number;
  mgmt: number;
  totalCores: number;
  effectiveEfficiency: number;
  /** Share of the sized capacity that the workload consumes, in percent. */
  utilization: { cpu: number; memory: number; storage: number };
}

export interface GpuPlan {
  requiredTps: number;
  benchmarkTps: number | null;
  replicas: number | null;
  /** Benchmark-derived count; null when no published benchmark applies. */
  estimate: number | null;
  count: number | null;
  gpuNodes: number;
  status: 'Benchmarked reference' | 'No matching benchmark' | 'No AI selected' | 'Manual count';
  note: string;
}

export interface CostEstimate {
  hostPricing: HostPricing;
  monthlyBase: number | null;
  hardware: number;
  annual: number | null;
  tco: number | null;
  knownAnnual: number;
  knownTco: number;
}

export type Calc = InfraSizing & GpuPlan & CostEstimate & { gpuReplicas: number | null; gpuCount: number | null };

export function sizeInfra(d: Design): InfraSizing {
  const growth = 1 + d.growth / 100;
  const cpu = ((d.vm * d.vcpu + (d.k8s ? d.k8sCpu : 0)) * growth) / Math.max(1, d.ratio);
  const memory = (d.vm * d.ram + (d.k8s ? d.k8sRam : 0)) * growth;
  const storage = ((d.vm * d.disk) / 1024) * growth;
  const rackAware = d.topology === 'Rack-aware cluster';
  const cpuNodes = Math.ceil(cpu / Math.max(1, (d.cores * d.util) / 100));
  const memNodes = Math.ceil(memory / Math.max(1, ((d.nodeRam - 48) * d.util) / 100));
  const effectiveEfficiency = rackAware ? (d.vm === 0 && !d.k8s ? 50 : 25) : d.storageEfficiency;
  const rawNeeded = storage / Math.max(0.05, effectiveEfficiency / 100) / (1 - Math.min(0.9, d.headroom / 100));
  const storageNodes = Math.ceil(rawNeeded / Math.max(1, d.nodeRaw));
  let nodes = Math.max(1, cpuNodes, memNodes, storageNodes) + (d.vm > 0 || d.k8s ? d.failureReserve : 0);
  if (rackAware) nodes = [2, 4, 6, 8].find((n) => n >= nodes) ?? nodes;
  const multiRack = d.topology === 'Multi-rack';
  const clusters = multiRack || rackAware ? 1 : Math.ceil(nodes / 16);
  const racks = multiRack
    ? Math.max(4, 1 + Math.max(3, Math.ceil(nodes / Math.max(1, d.nodesPerRack))))
    : rackAware
      ? 2
      : Math.max(1, Math.ceil(nodes / Math.max(1, d.nodesPerRack)));
  const drNodes = d.dr ? (d.drStrategy === 'Full capacity' ? nodes : Math.max(1, Math.ceil(nodes * 0.35))) : 0;
  const mgmt = d.mode === 'Disconnected' ? Math.max(3, d.managementNodes) : 0;
  const totalCores = (nodes + drNodes + mgmt) * d.cores;
  const pct = (demand: number, capacity: number) => (capacity > 0 ? Math.min(999, (demand / capacity) * 100) : 0);
  return {
    cpu, memory, storage, rawNeeded, cpuNodes, memNodes, storageNodes, nodes, clusters, racks, drNodes, mgmt, totalCores, effectiveEfficiency,
    utilization: {
      cpu: pct(cpu, nodes * d.cores),
      memory: pct(memory, nodes * Math.max(1, d.nodeRam - 48)),
      storage: pct(rawNeeded, nodes * d.nodeRaw),
    },
  };
}

export function planGpu(d: Design): GpuPlan {
  const plan = estimateGpu(d);
  if (!d.ai.length || d.gpuManual <= 0) return plan;
  const note = `Manual count of ${d.gpuManual} GPU(s) entered by the user${plan.count === null ? '; no published benchmark backs it' : `; the benchmark-based estimate is ${plan.count}`}. Validate against a measured load test and hardware support.`;
  return { ...plan, count: d.gpuManual, gpuNodes: Math.ceil(d.gpuManual / Math.max(1, d.gpuPerNode)), status: 'Manual count', note };
}

function estimateGpu(d: Design): GpuPlan {
  const requiredTps = (d.concurrent * d.outputTokens) / Math.max(1, d.latency);
  if (!d.ai.length) {
    return { requiredTps, benchmarkTps: null, replicas: null, estimate: null, count: 0, gpuNodes: 0, status: 'No AI selected', note: 'No AI scenarios selected.' };
  }
  const bench = benchmarks[d.model];
  const matching = d.gpu === 'NVIDIA A10' && !!bench && d.concurrent <= 8;
  if (!matching) {
    const note =
      d.concurrent > 8 && d.gpu === 'NVIDIA A10' && bench
        ? 'Peak concurrency exceeds the 8-request benchmark range. Performance sizing requires a measured load test.'
        : 'No exact model/GPU benchmark is loaded. No GPU quantity is asserted. Enter a GPU count manually if you have one.';
    return { requiredTps, benchmarkTps: null, replicas: null, estimate: null, count: null, gpuNodes: 0, status: 'No matching benchmark', note };
  }
  const bracket = ([1, 2, 4, 8] as const).find((x) => x >= d.concurrent) ?? 8;
  const benchmarkTps = bench.throughput[bracket];
  const replicas = Math.max(1, Math.ceil(requiredTps / (benchmarkTps * (1 - Math.min(0.9, d.gpuHeadroom / 100)))));
  const count = replicas + d.gpuReserve;
  return {
    requiredTps, benchmarkTps, replicas, estimate: count, count,
    gpuNodes: Math.ceil(count / Math.max(1, d.gpuPerNode)),
    status: 'Benchmarked reference',
    note: `Published A10 / ${d.model} benchmark at ${bracket} concurrent requests. Replicas assume independent single-GPU serving; validate load distribution, input mix and latency.`,
  };
}

export function estimateCost(d: Design, infra: InfraSizing, gpuCount: number | null): CostEstimate {
  const pricing = hostPricing(d);
  const monthlyBase = pricing.rate === null ? null : infra.totalCores * pricing.rate * (1 - d.discount / 100);
  const hardware = (infra.nodes + infra.drNodes + infra.mgmt) * d.hardwarePerNode + (gpuCount ?? 0) * d.gpuPerUnit;
  const knownAnnual = d.supportAnnual + d.serviceAnnual + d.energyAnnual;
  const annual = monthlyBase === null ? null : monthlyBase * 12 + knownAnnual;
  const knownTco = hardware + knownAnnual * d.term;
  return { hostPricing: pricing, monthlyBase, hardware, annual, tco: annual === null ? null : hardware + annual * d.term, knownAnnual, knownTco };
}

export function calculate(d: Design): Calc {
  const infra = sizeInfra(d);
  const gpu = planGpu(d);
  const cost = estimateCost(d, infra, gpu.count);
  return { ...infra, ...gpu, ...cost, gpuReplicas: gpu.replicas, gpuCount: gpu.count };
}
