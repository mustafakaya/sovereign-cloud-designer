import type { Design } from './design';
import { benchmarks, modelByName } from './catalog/models';
import { hostPricing, type HostPricing } from './pricing';
import { clusterDesign, demand } from './solution';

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

export type Calc = InfraSizing & GpuPlan & CostEstimate & {
  gpuReplicas: number | null; gpuCount: number | null;
  gpuCapacityUnknown?: boolean;
  clusterDistribution?: number[];
  aiPlans?: { id: string; name: string; model: string; gpu: string; requiredThroughputTps: number | null; modelMemoryGb: number | null; gpuMemoryDemandGb: number | null; plan: GpuPlan }[];
  allocations?: { siteId: string; clusterId: string; design: Design; calc: Calc }[];
};

export function sizeInfra(d: Design, demandOverride?: { cpu: number; memory: number; storage: number }): InfraSizing {
  const growth = 1 + d.growth / 100;
  const cpu = demandOverride?.cpu ?? ((d.vm * d.vcpu + (d.k8s ? d.k8sCpu : 0)) * growth) / Math.max(1, d.ratio);
  const memory = demandOverride?.memory ?? (d.vm * d.ram + (d.k8s ? d.k8sRam : 0)) * growth;
  const storage = demandOverride?.storage ?? ((d.vm * d.disk) / 1024) * growth;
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
  if (d.solution) return calculateSolution(d);
  const infra = sizeInfra(d);
  const gpu = planGpu(d);
  const cost = estimateCost(d, infra, gpu.count);
  return { ...infra, ...gpu, ...cost, gpuReplicas: gpu.replicas, gpuCount: gpu.count };
}

function calculateSolution(d: Design): Calc {
  const solution = d.solution!;
  const clusters = solution.sites.flatMap((s) => s.clusters);
  const allocations = solution.sites.flatMap((site) => site.clusters.map((cluster) => {
    const projected = clusterDesign(d, cluster);
    const load = demand(cluster);
    for (const link of solution.recovery.filter((r) => r.targetCluster === cluster.id)) {
      const source = clusters.find((c) => c.id === link.sourceCluster)!;
      const copy = demand(source);
      load.cpu += copy.cpu * link.capacityPercent / 100;
      load.memory += copy.memory * link.capacityPercent / 100;
      load.storage += copy.storage * link.capacityPercent / 100;
    }
    // Reserve capacity applies to recovery-only demand as well as active workloads.
    const active = load.cpu || load.memory || load.storage;
    const input = { ...projected, vm: active ? Math.max(1, projected.vm) : 0 };
    let infra = sizeInfra(input, load);
    let distribution = [infra.nodes];
    if (['Hyperconverged', 'Disaggregated'].includes(projected.topology) && infra.nodes > 16) {
      const count = Math.ceil(Math.max(infra.cpuNodes, infra.memNodes, infra.storageNodes) / (16 - (active ? projected.failureReserve : 0)));
      const perCluster = sizeInfra(input, { cpu: load.cpu / count, memory: load.memory / count, storage: load.storage / count });
      distribution = Array.from({ length: count }, () => perCluster.nodes);
      infra = {
        ...infra, nodes: perCluster.nodes * count, clusters: count, racks: perCluster.racks * count,
        cpuNodes: perCluster.cpuNodes * count, memNodes: perCluster.memNodes * count, storageNodes: perCluster.storageNodes * count,
        totalCores: (perCluster.nodes * count + infra.mgmt) * projected.cores,
        utilization: {
          cpu: load.cpu / (perCluster.nodes * count * projected.cores) * 100,
          memory: load.memory / (perCluster.nodes * count * Math.max(1, projected.nodeRam - 48)) * 100,
          storage: infra.rawNeeded / (perCluster.nodes * count * projected.nodeRaw) * 100,
        },
      };
    }
    const aiPlans = cluster.aiWorkloads.map((w) => {
      let plan = planGpu({ ...projected, ...w });
      const noServingBenchmark = w.ai.some((scenario) => ['Training', 'Fine-tuning', 'GPU-as-a-Service', 'Computer vision', 'Speech'].includes(scenario));
      if (noServingBenchmark) plan = {
        ...plan, benchmarkTps: null, replicas: null, estimate: null,
        count: w.gpuManual > 0 ? w.gpuManual : null,
        gpuNodes: w.gpuManual > 0 ? Math.ceil(w.gpuManual / w.gpuPerNode) : 0,
        status: w.gpuManual > 0 ? 'Manual count' : 'No matching benchmark',
        note: 'No workload-specific performance benchmark is loaded for these scenarios. Chat inference samples do not size training, fine-tuning, vision, speech or GPU-as-a-Service. Any manual count requires workload benchmarking.',
      };
      const modelMemoryGb = !noServingBenchmark && w.gpu === 'NVIDIA A10' ? modelByName(w.model)?.gpuMemoryGb ?? null : null;
      return {
        id: w.id, name: w.name, model: w.model, gpu: w.gpu, requiredThroughputTps: noServingBenchmark ? null : plan.requiredTps, modelMemoryGb,
        gpuMemoryDemandGb: modelMemoryGb !== null && plan.replicas !== null && !w.gpuManual ? modelMemoryGb * (plan.replicas + w.gpuReserve) : null,
        plan,
      };
    });
    const plans = aiPlans.map((a) => a.plan);
    const unknown = plans.some((p) => p.count === null);
    const gpuCount = unknown ? null : plans.reduce((n, p) => n + (p.count ?? 0), 0);
    const gpuNodes = plans.reduce((n, p) => n + p.gpuNodes, 0);
    const gpu = plans[0] ?? planGpu({ ...projected, ai: [] });
    const replicas = plans.length && plans.every((p) => p.replicas !== null) ? plans.reduce((n, p) => n + p.replicas!, 0) : null;
    const estimate = plans.length && plans.every((p) => p.estimate !== null) ? plans.reduce((n, p) => n + p.estimate!, 0) : null;
    // GPU pools are dedicated; never count them as workload nodes or omit their billed cores.
    const costInfra = { ...infra, totalCores: infra.totalCores + gpuNodes * projected.cores };
    const cost = estimateCost(projected, costInfra, gpuCount);
    cost.hardware += gpuNodes * projected.hardwarePerNode;
    cost.knownTco += gpuNodes * projected.hardwarePerNode;
    if (cost.tco !== null) cost.tco += gpuNodes * projected.hardwarePerNode;
    if (unknown) { cost.tco = null; cost.annual = null; cost.monthlyBase = null; }
    const calc: Calc = {
      ...costInfra, ...gpu, ...cost, aiPlans, clusterDistribution: distribution, gpuCapacityUnknown: unknown,
      gpuNodes, gpuCount, count: gpuCount, gpuReplicas: replicas, replicas, estimate,
      benchmarkTps: plans.length === 1 ? gpu.benchmarkTps : null,
      status: unknown ? 'No matching benchmark' : plans.some((p) => p.status === 'Manual count') ? 'Manual count' : gpu.status,
      requiredTps: aiPlans.reduce((n, p) => n + (p.requiredThroughputTps ?? 0), 0),
      note: aiPlans.map((a) => `${a.name}: ${a.plan.note}`).join(' ') || gpu.note,
    };
    return { siteId: site.id, clusterId: cluster.id, design: projected, calc };
  }));
  const base = allocations[0].calc;
  const sum = (key: keyof InfraSizing) => allocations.reduce((n, a) => n + (typeof a.calc[key] === 'number' ? a.calc[key] as number : 0), 0);
  const sumKnown = (key: 'tco' | 'annual' | 'monthlyBase' | 'gpuCount') => allocations.some((a) => a.calc[key] === null) ? null : allocations.reduce((n, a) => n + (a.calc[key] ?? 0), 0);
  return {
    ...base, allocations,
    gpuCapacityUnknown: allocations.some((a) => a.calc.gpuCapacityUnknown),
    cpu: sum('cpu'), memory: sum('memory'), storage: sum('storage'), rawNeeded: sum('rawNeeded'),
    cpuNodes: sum('cpuNodes'), memNodes: sum('memNodes'), storageNodes: sum('storageNodes'),
    nodes: sum('nodes'), clusters: sum('clusters'), racks: sum('racks'), mgmt: sum('mgmt'), drNodes: 0,
    totalCores: sum('totalCores'), gpuCount: sumKnown('gpuCount'), count: sumKnown('gpuCount'),
    gpuNodes: allocations.reduce((n, a) => n + a.calc.gpuNodes, 0),
    hardware: allocations.reduce((n, a) => n + a.calc.hardware, 0),
    knownAnnual: allocations.reduce((n, a) => n + a.calc.knownAnnual, 0),
    knownTco: allocations.reduce((n, a) => n + a.calc.knownTco, 0),
    tco: sumKnown('tco'), annual: sumKnown('annual'), monthlyBase: sumKnown('monthlyBase'),
    note: 'Per-cluster sizing. Recovery allocations are capacity targets, not replication or failover support approval.',
  };
}
