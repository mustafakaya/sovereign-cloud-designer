import { z } from 'zod';
import { CONNECTIVITY_IDS, REGION_NAMES, TRANSPORTS } from './catalog/connectivity';
import { PRICING_MODES } from './pricing';

export const MODES = ['Connected', 'Disconnected'] as const;
export const TOPOLOGIES = ['Hyperconverged', 'Rack-aware cluster', 'Disaggregated', 'Multi-rack'] as const;
export const DR_STRATEGIES = ['Warm standby', 'Full capacity'] as const;
export const REPLICATIONS = ['Asynchronous', 'Synchronous', 'Backup / restore'] as const;
export const TENANCIES = ['Single tenant', 'Dedicated per tenant', 'Shared logical'] as const;
export const PRICE_PATHS = ['Microsoft purchase', 'OEM purchase'] as const;
export const AI_SCENARIOS = [
  'Enterprise assistant',
  'RAG',
  'Agentic AI',
  'Document intelligence',
  'Computer vision',
  'Speech',
  'Fine-tuning',
  'Training',
  'GPU-as-a-Service',
] as const;
export const MODEL_CATEGORIES = ['SLM', 'LLM', 'Reasoning', 'Speech', 'Embeddings', 'Guardrails'] as const;
export const OEMS = ['Not selected', 'Dell', 'HPE', 'Lenovo', 'Fujitsu', 'DataON', 'Cisco', 'Other'] as const;

export type Mode = (typeof MODES)[number];
export type Topology = (typeof TOPOLOGIES)[number];
export type AiScenario = (typeof AI_SCENARIOS)[number];
export type ModelCategory = (typeof MODEL_CATEGORIES)[number];

/** Single source of truth for numeric ranges: used by the Zod schema and by the generated form controls. */
export const RANGES = {
  rpo: [0, 100000, 1],
  rto: [0, 100000, 1],
  bandwidth: [0, 400, 1],
  vm: [0, 100000, 1],
  vcpu: [1, 512, 1],
  ram: [1, 4096, 1],
  disk: [1, 100000, 1],
  k8sCpu: [0, 100000, 1],
  k8sRam: [0, 100000, 1],
  growth: [0, 500, 1],
  ratio: [1, 16, 1],
  cores: [1, 512, 1],
  nodeRam: [16, 16384, 1],
  nodeRaw: [1, 1000, 1],
  util: [10, 95, 1],
  headroom: [0, 80, 1],
  failureReserve: [0, 4, 1],
  storageEfficiency: [10, 95, 1],
  nodesPerRack: [1, 64, 1],
  rackLatency: [0, 100, 0.1],
  rackNic: [10, 400, 1],
  tenantCount: [1, 1000, 1],
  gpuPerNode: [1, 16, 1],
  concurrent: [1, 100000, 1],
  outputTokens: [1, 100000, 1],
  latency: [1, 100000, 1],
  gpuHeadroom: [0, 80, 1],
  gpuReserve: [0, 100, 1],
  gpuManual: [0, 4096, 1],
  licenseRate: [0, 1000, 0.01],
  hardwarePerNode: [0, 10000000, 1],
  gpuPerUnit: [0, 1000000, 1],
  supportAnnual: [0, 100000000, 1],
  serviceAnnual: [0, 100000000, 1],
  energyAnnual: [0, 100000000, 1],
  term: [1, 10, 1],
  managementNodes: [0, 100, 1],
  discount: [0, 100, 1],
} as const;

export type NumericKey = keyof typeof RANGES;
const n = (k: NumericKey) => z.number().min(RANGES[k][0]).max(RANGES[k][1]);

export const legacyDesignSchema = z.object({
  project: z.string().max(120),
  mode: z.enum(MODES),
  region: z.enum(REGION_NAMES),
  connectivity: z.enum(CONNECTIVITY_IDS),
  privateTransport: z.enum(TRANSPORTS),
  topology: z.enum(TOPOLOGIES),
  externalStorage: z.boolean(),
  // sovereignty requirements
  dataResidency: z.boolean(),
  operatorSovereignty: z.boolean(),
  airGap: z.boolean(),
  keyControl: z.boolean(),
  // disaster recovery
  dr: z.boolean(),
  drStrategy: z.enum(DR_STRATEGIES),
  replication: z.enum(REPLICATIONS),
  rpo: n('rpo'),
  rto: n('rto'),
  bandwidth: n('bandwidth'),
  // workloads
  vm: n('vm'),
  vcpu: n('vcpu'),
  ram: n('ram'),
  disk: n('disk'),
  k8s: z.boolean(),
  k8sCpu: n('k8sCpu'),
  k8sRam: n('k8sRam'),
  growth: n('growth'),
  ratio: n('ratio'),
  // node and storage assumptions
  cores: n('cores'),
  nodeRam: n('nodeRam'),
  nodeRaw: n('nodeRaw'),
  util: n('util'),
  headroom: n('headroom'),
  failureReserve: n('failureReserve'),
  storageEfficiency: n('storageEfficiency'),
  nodesPerRack: n('nodesPerRack'),
  rackLatency: n('rackLatency'),
  rackNic: n('rackNic'),
  // tenancy
  tenancy: z.enum(TENANCIES),
  tenantCount: n('tenantCount'),
  // services and AI
  services: z.array(z.string()),
  ai: z.array(z.enum(AI_SCENARIOS)),
  modelCategory: z.enum(MODEL_CATEGORIES),
  model: z.string(),
  embeddingModel: z.string(),
  speechModel: z.string(),
  guardrailModel: z.string(),
  gpu: z.string(),
  gpuPerNode: n('gpuPerNode'),
  concurrent: n('concurrent'),
  outputTokens: n('outputTokens'),
  latency: n('latency'),
  gpuHeadroom: n('gpuHeadroom'),
  gpuReserve: n('gpuReserve'),
  gpuManual: n('gpuManual'),
  // OEM
  oem: z.string(),
  sku: z.string(),
  catalogId: z.string(),
  catalogConfigurationId: z.string().max(120).default(''),
  // commercial
  pricePath: z.enum(PRICE_PATHS),
  pricingMode: z.enum(PRICING_MODES),
  licenseRate: n('licenseRate').nullable(),
  hardwarePerNode: n('hardwarePerNode'),
  gpuPerUnit: n('gpuPerUnit'),
  supportAnnual: n('supportAnnual'),
  serviceAnnual: n('serviceAnnual'),
  energyAnnual: n('energyAnnual'),
  term: n('term'),
  managementNodes: n('managementNodes'),
  ahub: z.boolean(),
  discount: n('discount'),
});

const id = z.string().min(1).max(120);
const amount = z.number().finite().nonnegative();
export const vmGroupSchema = z.object({
  id, name: z.string().min(1), count: n('vm').int(), vcpu: n('vcpu').int(),
  ram: n('ram'), disk: amount.max(100000), growth: n('growth'), ratio: n('ratio'),
});
export const kubernetesGroupSchema = z.object({
  id, name: z.string().min(1), cpu: n('k8sCpu'), ram: n('k8sRam'), storage: amount, growth: n('growth'), ratio: n('ratio'),
});
export const aiGroupSchema = legacyDesignSchema.pick({
  ai: true, modelCategory: true, model: true, embeddingModel: true, speechModel: true, guardrailModel: true,
  gpu: true, gpuPerNode: true, concurrent: true, outputTokens: true, latency: true,
  gpuHeadroom: true, gpuReserve: true, gpuManual: true,
}).extend({ id, name: z.string().min(1) });
export const clusterSettingsSchema = legacyDesignSchema.omit({
  project: true, vm: true, vcpu: true, ram: true, disk: true, k8s: true, k8sCpu: true, k8sRam: true,
  growth: true, ratio: true, ai: true, modelCategory: true, model: true, embeddingModel: true,
  speechModel: true, guardrailModel: true, gpu: true, gpuPerNode: true, concurrent: true,
  outputTokens: true, latency: true, gpuHeadroom: true, gpuReserve: true, gpuManual: true,
  dr: true, drStrategy: true, replication: true, rpo: true, rto: true, bandwidth: true,
});
export const solutionSchema = z.object({
  sites: z.array(z.object({
    id, name: z.string().min(1), role: z.enum(['Active', 'Recovery', 'Mixed']),
    clusters: z.array(z.object({
      id, name: z.string().min(1), settings: clusterSettingsSchema,
      vms: z.array(vmGroupSchema), kubernetes: z.array(kubernetesGroupSchema),
      aiWorkloads: z.array(aiGroupSchema),
    })).min(1),
  })).min(1),
  recovery: z.array(z.object({
    id, sourceCluster: id, targetCluster: id, capacityPercent: amount.max(100),
    rpo: amount, rto: amount, bandwidth: amount,
    replication: z.enum(REPLICATIONS),
  })),
}).superRefine((solution, ctx) => {
  const ids = new Set<string>();
  const clusters = new Map<string, string>();
  for (const site of solution.sites) {
    for (const entity of [site, ...site.clusters, ...site.clusters.flatMap((c) => [...c.vms, ...c.kubernetes, ...c.aiWorkloads])]) {
      if (ids.has(entity.id)) ctx.addIssue({ code: 'custom', message: `Duplicate entity ID: ${entity.id}` });
      ids.add(entity.id);
    }
    for (const cluster of site.clusters) clusters.set(cluster.id, site.id);
  }
  const targets = new Set<string>();
  for (const link of solution.recovery) {
    if (!clusters.has(link.sourceCluster) || !clusters.has(link.targetCluster) || link.sourceCluster === link.targetCluster)
      ctx.addIssue({ code: 'custom', message: 'Recovery must reference distinct existing clusters.' });
    const pair = `${link.sourceCluster}>${link.targetCluster}`;
    if (targets.has(pair)) ctx.addIssue({ code: 'custom', message: 'Duplicate recovery allocation.' });
    targets.add(pair);
    if (clusters.get(link.sourceCluster) === clusters.get(link.targetCluster))
      ctx.addIssue({ code: 'custom', message: 'Site disaster recovery requires source and target clusters at different sites.' });
  }
  const active = new Set<string>();
  const visited = new Set<string>();
  const visit = (clusterId: string): boolean => {
    if (active.has(clusterId)) return true;
    if (visited.has(clusterId)) return false;
    active.add(clusterId);
    for (const link of solution.recovery.filter((r) => r.sourceCluster === clusterId)) if (visit(link.targetCluster)) return true;
    active.delete(clusterId); visited.add(clusterId); return false;
  };
  if ([...clusters.keys()].some(visit)) ctx.addIssue({ code: 'custom', message: 'Cyclic recovery allocations require engineering review; model independent targets without a recovery loop.' });
});
export const designSchema = legacyDesignSchema.extend({
  solution: solutionSchema.optional(),
  requirementLinks: z.array(z.object({ requirementId: id, clusterId: id, workloadId: z.string(), field: z.string(), sourceIds: z.array(z.string()) })).optional(),
});
export type Design = z.infer<typeof designSchema>;
export type Solution = z.infer<typeof solutionSchema>;
export type Cluster = Solution['sites'][number]['clusters'][number];
export type VmGroup = z.infer<typeof vmGroupSchema>;

export const initial: Design = {
  project: 'New sovereign cloud design',
  mode: 'Connected',
  region: 'Not selected',
  connectivity: 'Enterprise proxy + Arc gateway',
  privateTransport: 'ExpressRoute',
  topology: 'Hyperconverged',
  externalStorage: false,
  dataResidency: false,
  operatorSovereignty: false,
  airGap: false,
  keyControl: false,
  dr: false,
  drStrategy: 'Warm standby',
  replication: 'Asynchronous',
  rpo: 60,
  rto: 240,
  bandwidth: 10,
  vm: 0,
  vcpu: 4,
  ram: 16,
  disk: 200,
  k8s: false,
  k8sCpu: 0,
  k8sRam: 0,
  growth: 20,
  ratio: 4,
  cores: 64,
  nodeRam: 512,
  nodeRaw: 16,
  util: 70,
  headroom: 25,
  failureReserve: 0,
  storageEfficiency: 50,
  nodesPerRack: 8,
  rackLatency: 0.5,
  rackNic: 25,
  tenancy: 'Single tenant',
  tenantCount: 1,
  services: [],
  ai: [],
  modelCategory: 'SLM',
  model: 'Phi-4-mini-instruct',
  embeddingModel: 'Qwen3-Embedding',
  speechModel: 'Whisper',
  guardrailModel: 'None',
  gpu: 'NVIDIA A10',
  gpuPerNode: 2,
  concurrent: 8,
  outputTokens: 500,
  latency: 20,
  gpuHeadroom: 20,
  gpuReserve: 1,
  gpuManual: 0,
  oem: 'Not selected',
  sku: '',
  catalogId: '',
  catalogConfigurationId: '',
  pricePath: 'Microsoft purchase',
  pricingMode: 'Published rates',
  licenseRate: null,
  hardwarePerNode: 0,
  gpuPerUnit: 0,
  supportAnnual: 0,
  serviceAnnual: 0,
  energyAnnual: 0,
  term: 3,
  managementNodes: 0,
  ahub: false,
  discount: 0,
};

/** A fully populated example used by the "Load sample" action and by tests. */
export const sampleDesign: Design = {
  ...initial,
  project: 'Sovereign private cloud – reference design',
  region: 'West Europe',
  connectivity: 'Private path',
  privateTransport: 'ExpressRoute',
  dataResidency: true,
  operatorSovereignty: true,
  dr: true,
  vm: 120,
  vcpu: 4,
  ram: 16,
  disk: 200,
  k8s: true,
  k8sCpu: 48,
  k8sRam: 192,
  growth: 30,
  failureReserve: 1,
  tenancy: 'Dedicated per tenant',
  tenantCount: 3,
  services: ['Azure Local VMs', 'AKS', 'Container Registry', 'SQL Server (IaaS)', 'Foundry Local', 'Defender for Cloud', 'Trusted Launch VMs'],
  ai: ['RAG', 'Agentic AI'],
  oem: 'Dell',
  hardwarePerNode: 45000,
  gpuPerUnit: 4000,
  supportAnnual: 60000,
  energyAnnual: 24000,
};

/** Validates field by field so one bad value never discards the rest of a persisted design. */
export function sanitizeDesign(raw: unknown): Design {
  const out: Record<string, unknown> = { ...initial };
  if (raw && typeof raw === 'object') {
    const src = raw as Record<string, unknown>;
    for (const key of Object.keys(designSchema.shape) as (keyof Design)[]) {
      if (!(key in src)) continue;
      const parsed = designSchema.shape[key].safeParse(src[key]);
      if (parsed.success) out[key] = parsed.data;
    }
    if (!('pricingMode' in src) && typeof src.licenseRate === 'number' && designSchema.shape.licenseRate.safeParse(src.licenseRate).success) {
      if (src.licenseRate === 10) out.licenseRate = null;
      else out.pricingMode = 'Manual quote';
    }
  }
  return out as Design;
}
