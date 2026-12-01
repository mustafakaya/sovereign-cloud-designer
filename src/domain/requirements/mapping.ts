import { clusterSettingsSchema, designSchema, initial, solutionSchema, type Design, type Solution } from '../design';
import { conflicts } from './analyze';
import { requirementsSchema, type Requirement } from './contracts';
import { serviceByLabel } from '../catalog/services';

export function emptySolution(): Solution {
  return { sites: [{ id: 'site-1', name: 'Customer site', role: 'Active', clusters: [{
    id: 'cluster-1', name: 'Cluster 1', settings: clusterSettingsSchema.parse(initial), vms: [], kubernetes: [], aiWorkloads: [],
  }] }], recovery: [] };
}

export interface MappingPreview { design: Design; changes: string[]; missing: string[]; unmapped: string[] }

export function previewMapping(current: Design, requirements: Requirement[], target: Solution): MappingPreview {
  requirementsSchema.parse(requirements);
  const collisions = conflicts(requirements);
  if (collisions.length) throw new Error(`Resolve conflicting requirements: ${collisions.map((c) => c.requirements.join(', ')).join('; ')}`);
  const solution = structuredClone(solutionSchema.parse(target));
  const changes: string[] = [];
  const missing: string[] = [];
  const unmapped: string[] = [];
  for (const r of requirements.filter((r) => r.status === 'Accepted')) {
    if (!r.mappings.length) { unmapped.push(r.id); continue; }
    const cluster = solution.sites.flatMap((s) => s.clusters).find((c) => c.id === r.clusterId);
    if (!cluster) { missing.push(`${r.id}: select a destination cluster.`); continue; }
    for (const m of r.mappings) {
      const path = `${cluster.id}/${r.workloadId || 'settings'}/${m.field}`;
      const workload = [...cluster.vms, ...cluster.kubernetes, ...cluster.aiWorkloads].find((w) => w.id === r.workloadId);
      const key = m.field === 'vm' ? 'count' : m.field === 'k8sCpu' ? 'cpu' : m.field === 'k8sRam' ? 'ram' : m.field === 'k8sStorage' ? 'storage' : m.field;
      const workloadField = ['vm', 'vcpu', 'ram', 'disk', 'growth', 'k8sCpu', 'k8sRam', 'k8sStorage', 'ai', 'gpu', 'concurrent', 'outputTokens', 'latency'].includes(m.field);
      const before = Reflect.get(workloadField ? workload ?? {} : cluster.settings, key);
      changes.push(`${r.id}: ${path}: ${JSON.stringify(before) ?? '(not set)'} → ${JSON.stringify(m.value)}`);
      if (['vm', 'vcpu', 'ram', 'disk', 'growth'].includes(m.field)) {
        if (!r.workloadId) { missing.push(`${r.id}: select a VM workload group.`); continue; }
        const vm = cluster.vms.find((w) => w.id === r.workloadId);
        if (!vm) { missing.push(`${r.id}: VM group does not exist; add it before mapping.`); continue; }
        if (typeof m.value !== 'number') throw new Error(`${r.id}: expected a numeric workload value.`);
        if (m.field === 'vm') vm.count = m.value;
        if (m.field === 'vcpu') vm.vcpu = m.value;
        if (m.field === 'ram') vm.ram = m.value;
        if (m.field === 'disk') vm.disk = m.value;
        if (m.field === 'growth') vm.growth = m.value;
      } else if (['k8sCpu', 'k8sRam', 'k8sStorage'].includes(m.field)) {
        const group = cluster.kubernetes.find((w) => w.id === r.workloadId);
        if (!group || typeof m.value !== 'number') { missing.push(`${r.id}: select a Kubernetes workload group and numeric value.`); continue; }
        if (m.field === 'k8sCpu') group.cpu = m.value;
        if (m.field === 'k8sRam') group.ram = m.value;
        if (m.field === 'k8sStorage') group.storage = m.value;
      } else if (['ai', 'gpu', 'concurrent', 'outputTokens', 'latency'].includes(m.field)) {
        const group = cluster.aiWorkloads.find((w) => w.id === r.workloadId);
        if (!group) { missing.push(`${r.id}: select an AI workload group.`); continue; }
        if (m.field === 'ai') {
          const parsed = designSchema.shape.ai.element.parse(m.value);
          if (!group.ai.includes(parsed)) group.ai.push(parsed);
        } else Object.assign(group, { [m.field]: m.value });
      } else if (m.field === 'services') {
        const value = String(m.value);
        if (!serviceByLabel(value)) throw new Error(`${r.id}: unknown service; retain it as an unmapped requirement for engineering review.`);
        if (!cluster.settings.services.includes(value)) cluster.settings.services.push(value);
      } else {
        if (!(m.field in clusterSettingsSchema.shape)) throw new Error(`${r.id}: invalid mapping target.`);
        Object.assign(cluster.settings, { [m.field]: m.value });
      }
    }
  }
  const parsed = solutionSchema.safeParse(solution);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const requirementLinks = requirements.filter((r) => r.status === 'Accepted').flatMap((r) => r.mappings.map((m) => ({
    requirementId: r.id, clusterId: r.clusterId, workloadId: r.workloadId, field: m.field, sourceIds: r.sources.map((s) => s.id),
  }))).filter((r) => r.clusterId);
  return { design: designSchema.parse({ ...current, solution: parsed.data, requirementLinks }), changes, missing, unmapped };
}

export function requiredApprovals(solution: Solution) {
  const fields: { path: string; label: string; value: unknown }[] = [
    { path: 'engine/hostMemoryReserveGb', label: 'Reference host memory reserve (GB per workload node; validate applicability)', value: 48 },
  ];
  if (solution.sites.some((s) => s.clusters.some((c) => c.settings.mode === 'Disconnected')))
    fields.push({ path: 'engine/referenceManagementMinimum', label: 'Reference disconnected management minimum (dedicated nodes per cluster profile; requires validation)', value: 3 });
  for (const site of solution.sites) for (const c of site.clusters) {
    for (const [key, value] of Object.entries(c.settings).filter(([key]) => ['mode', 'topology', 'cores', 'nodeRam', 'nodeRaw', 'util', 'headroom', 'failureReserve', 'storageEfficiency', 'nodesPerRack', 'rackLatency', 'rackNic', 'managementNodes', 'pricePath', 'pricingMode', 'licenseRate', 'hardwarePerNode', 'gpuPerUnit', 'supportAnnual', 'serviceAnnual', 'energyAnnual', 'term', 'ahub', 'discount'].includes(key)))
      fields.push({ path: `${c.id}/settings/${key}`, label: `${site.name} / ${c.name}: ${key}`, value });
    for (const w of [...c.vms, ...c.kubernetes, ...c.aiWorkloads])
      for (const [key, value] of Object.entries(w)) if (!['id', 'name'].includes(key))
        fields.push({ path: `${c.id}/${w.id}/${key}`, label: `${site.name} / ${w.name}: ${key}`, value });
  }
  for (const link of solution.recovery) for (const [key, value] of Object.entries(link)) if (key !== 'id')
    fields.push({ path: `recovery/${link.id}/${key}`, label: `Recovery ${link.id}: ${key}`, value });
  return fields;
}
