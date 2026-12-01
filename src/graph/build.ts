import { calculate, type Calc } from '../domain/sizing';
import type { Design } from '../domain/design';
import { GraphBuilder, oemLabel, type Ctx } from './builder';
import { sovereignAi, hasInferenceCore } from './contributors/ai';
import { controlPlane } from './contributors/controlPlane';
import { connectivity } from './contributors/connectivity';
import { localServices, platform, workloadLinks } from './contributors/datacenter';
import { disasterRecovery } from './contributors/disasterRecovery';
import { physical } from './contributors/physical';
import { tenancy } from './contributors/tenancy';
import { FLOW_META, type ArchGraph, type FlowDef, type FlowId } from './types';

/**
 * Pure function of the design: no scenario or selection state is read here.
 * Order of calls defines top-to-bottom order of layers inside the datacenter.
 */
export function buildGraph(d: Design, c: Calc = calculate(d)): ArchGraph {
  if (d.solution && c.allocations) return buildSolutionGraph(d, c);
  const b = new GraphBuilder();
  const anchors: Ctx['anchors'] = { platform: 'plat.instance', compute: [], storage: [], gpu: null, model: null };
  const ctx: Ctx = { d, c, b, anchors };

  b.frame('frame.root', { kind: 'frame', layer: 'site', label: '',   layout: { dir: 'column', gap: 48, pad: 0 } });
  if (d.mode === 'Connected') controlPlane(ctx);
    connectivity(ctx);
  b.frame('frame.sites', { kind: 'frame', layer: 'site', parentId: 'frame.root', label: '', layout: { dir: 'row', gap: 72, pad: 0 } });
  b.group('site.primary', {
    kind: 'site', layer: 'site', parentId: 'frame.sites', label: d.dr ? 'Primary sovereign datacenter' : 'Sovereign datacenter',
    sublabel: `${d.topology} · ${oemLabel(d)}`, layout: { dir: 'column', gap: 10, pad: d.mode === 'Disconnected' ? 24 : 12 }, badges: ['Sovereign boundary'], focusIn: ['security'], grow: 1,
  });

  if (d.mode === 'Disconnected') controlPlane(ctx);

  const aiCore = hasInferenceCore(d.ai) && d.ai.length > 0;
  sovereignAi(ctx);
  localServices(ctx, aiCore);
  tenancy(ctx);
  platform(ctx);
  physical(ctx);
  workloadLinks(ctx);
  disasterRecovery(ctx);
  b.prune();

  const flows: FlowDef[] = (Object.keys(FLOW_META) as FlowId[])
    .map((id) => ({ id, ...FLOW_META[id], edgeIds: b.edges.filter((e) => e.flow === id).map((e) => e.id) }))
    .filter((f) => f.edgeIds.length);

  const structureKey = [
    b.nodes.map((n) => `${n.id}@${n.parentId ?? ''}#${n.count ?? ''}`).join('|'),
    b.edges.map((e) => e.id).join('|'),
  ].join('::');

  return { nodes: b.nodes, edges: b.edges, flows, structureKey, anchors };
}

export const ROOT_ID = 'frame.root';

function buildSolutionGraph(d: Design, c: Calc): ArchGraph {
  const b = new GraphBuilder();
  b.frame(ROOT_ID, { kind: 'frame', layer: 'site', label: '', layout: { dir: 'column', gap: 48, pad: 0 } });
  const compute: string[] = [];
  const storage: string[] = [];
  for (const site of d.solution!.sites) {
    b.group(site.id, { kind: 'solution-site', layer: 'site', parentId: ROOT_ID, label: site.name, sublabel: `${site.role} site · planning candidate`, layout: { dir: 'column', gap: 28, pad: 16 } });
    for (const cluster of site.clusters) {
      const allocation = c.allocations!.find((a) => a.clusterId === cluster.id)!;
      const prefix = `${site.id}/${cluster.id}/`;
      const map = (id: string) => prefix + id;
      const local = buildGraph(allocation.design, allocation.calc);
      const firstGpu = allocation.calc.aiPlans?.[0]?.plan;
      for (const n of local.nodes) {
        if (n.id === ROOT_ID || n.id === 'frame.sites') continue;
        const parentId = n.parentId === ROOT_ID || n.parentId === 'frame.sites' ? site.id : n.parentId ? map(n.parentId) : site.id;
        const label = n.id === 'site.primary' ? cluster.name : n.label;
        const sublabel = n.kind === 'vms' ? cluster.vms.map((w) => `${w.name}: ${w.count} × ${w.vcpu} vCPU / ${w.ram} GB / ${w.disk} GB`).join('; ')
          : n.kind === 'k8s' ? cluster.kubernetes.map((w) => `${w.name}: ${w.cpu} vCPU / ${w.ram} GB / ${w.storage} GB PV`).join('; ') : n.sublabel;
        const gpu = n.id === 'phys.gpu' && firstGpu ? { count: firstGpu.count, sublabel: `${firstGpu.count === null ? 'Unknown total' : firstGpu.gpuNodes} dedicated GPU node(s) · first AI group` } : {};
        b.nodes.push({ ...n, id: map(n.id), parentId, label, sublabel, ...gpu, meta: { ...n.meta, siteId: site.id, clusterId: cluster.id, localId: n.id } });
      }
      for (const e of local.edges) b.edges.push({ ...e, id: map(e.id), source: map(e.source), target: map(e.target) });
      compute.push(...local.anchors.compute.map(map));
      storage.push(...local.anchors.storage.map(map));
      for (const w of cluster.aiWorkloads.slice(1)) {
        const plan = allocation.calc.aiPlans!.find((p) => p.id === w.id)!.plan;
        const extra = buildGraph({ ...allocation.design, ...w }, { ...allocation.calc, ...plan, gpuCount: plan.count, gpuReplicas: plan.replicas });
        const aiNodes = extra.nodes.filter((n) => n.layer === 'ai' || n.id === 'phys.gpu');
        const ids = new Set(aiNodes.map((n) => n.id));
        const aiId = (id: string) => `${prefix}${w.id}/${id}`;
        for (const n of aiNodes) b.nodes.push({
          ...n, id: aiId(n.id), parentId: n.parentId && ids.has(n.parentId) ? aiId(n.parentId) : map(n.id === 'phys.gpu' ? 'g.physical' : 'site.primary'),
          meta: { ...n.meta, siteId: site.id, clusterId: cluster.id, aiWorkloadId: w.id, localId: n.id },
        });
        for (const e of extra.edges) if (ids.has(e.source) && ids.has(e.target))
          b.edges.push({ ...e, id: aiId(e.id), source: aiId(e.source), target: aiId(e.target) });
      }
    }
  }
  for (const link of d.solution!.recovery) {
    const source = c.allocations!.find((a) => a.clusterId === link.sourceCluster)!;
    const target = c.allocations!.find((a) => a.clusterId === link.targetCluster)!;
    b.edges.push({
      id: link.id, source: `${source.siteId}/${source.clusterId}/site.primary`, target: `${target.siteId}/${target.clusterId}/site.primary`,
      flow: 'replication', label: `${link.replication} · RPO ${link.rpo} min`, alwaysLabel: true,
      explanation: `${link.capacityPercent}% recovery capacity allocation; RTO ${link.rto} min. Replication and failover require engineering validation.`,
    });
  }
  const flows = (Object.keys(FLOW_META) as FlowId[]).map((id) => ({ id, ...FLOW_META[id], edgeIds: b.edges.filter((e) => e.flow === id).map((e) => e.id) })).filter((f) => f.edgeIds.length);
  for (const node of b.nodes) {
    const fields = node.kind === 'vms' ? ['vm', 'vcpu', 'ram', 'disk', 'growth']
      : node.kind === 'k8s' ? ['k8sCpu', 'k8sRam', 'k8sStorage']
      : node.layer === 'ai' || node.kind === 'gpu' ? ['ai', 'gpu', 'concurrent', 'outputTokens', 'latency']
      : node.layer === 'control' || node.layer === 'connectivity' ? ['mode', 'dataResidency', 'airGap', 'operatorSovereignty', 'services', 'keyControl']
      : null;
    node.requirementIds = [...new Set((d.requirementLinks ?? []).filter((link) => link.clusterId === node.meta?.clusterId && (!fields || fields.includes(link.field))).map((link) => link.requirementId))];
  }
  for (const edge of b.edges) edge.requirementIds = [...new Set(b.nodes.filter((n) => n.id === edge.source || n.id === edge.target).flatMap((n) => n.requirementIds ?? []))];
  return { nodes: b.nodes, edges: b.edges, flows, structureKey: b.nodes.map((n) => `${n.id}@${n.parentId}:${n.count}`).join('|'), anchors: { platform: '', compute, storage, gpu: null, model: null } };
}
