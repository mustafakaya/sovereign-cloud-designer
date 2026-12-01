import { aiGroupSchema, clusterSettingsSchema, initial, type Cluster, type Design, type Solution } from './design';

export function toSolution(d: Design): Solution {
  if (d.solution) return d.solution;
  const primary: Cluster = {
    id: 'primary', name: 'Primary cluster', settings: clusterSettingsSchema.parse(d),
    vms: [{ id: 'vm-primary', name: 'Virtual machines', count: d.vm, vcpu: d.vcpu, ram: d.ram, disk: d.disk, growth: d.growth, ratio: d.ratio }],
    kubernetes: d.k8s ? [{ id: 'k8s-primary', name: 'Kubernetes', cpu: d.k8sCpu, ram: d.k8sRam, storage: 0, growth: d.growth, ratio: d.ratio }] : [],
    aiWorkloads: d.ai.length ? [aiGroupSchema.parse({ ...d, id: 'ai-primary', name: 'AI serving' })] : [],
  };
  return {
    sites: [
      { id: 'site-primary', name: 'Primary datacenter', role: 'Active', clusters: [primary] },
      ...(d.dr ? [{ id: 'site-recovery', name: 'Recovery datacenter', role: 'Recovery' as const, clusters: [{ ...primary, id: 'recovery', name: 'Recovery cluster', vms: [], kubernetes: [], aiWorkloads: [] }] }] : []),
    ],
    recovery: d.dr ? [{ id: 'legacy-dr', sourceCluster: 'primary', targetCluster: 'recovery', capacityPercent: d.drStrategy === 'Full capacity' ? 100 : 35, rpo: d.rpo, rto: d.rto, bandwidth: d.bandwidth, replication: d.replication }] : [],
  };
}

export function clusterDesign(d: Design, cluster: Cluster): Design {
  const ai = cluster.aiWorkloads[0];
  return {
    ...initial, ...d, solution: undefined, ...cluster.settings,
    ...(ai ?? { ai: [] }), project: cluster.name, dr: false,
    vm: cluster.vms.reduce((n, w) => n + w.count, 0),
    k8s: cluster.kubernetes.length > 0,
    k8sCpu: cluster.kubernetes.reduce((n, w) => n + w.cpu, 0),
    k8sRam: cluster.kubernetes.reduce((n, w) => n + w.ram, 0),
  };
}

export function demand(cluster: Cluster) {
  const out = { cpu: 0, memory: 0, storage: 0 };
  for (const w of cluster.vms) {
    const growth = 1 + w.growth / 100;
    out.cpu += w.count * w.vcpu * growth / w.ratio;
    out.memory += w.count * w.ram * growth;
    out.storage += w.count * w.disk * growth / 1024;
  }
  for (const w of cluster.kubernetes) {
    const growth = 1 + w.growth / 100;
    out.cpu += w.cpu * growth / w.ratio;
    out.memory += w.ram * growth;
    out.storage += w.storage * growth / 1024;
  }
  return out;
}
