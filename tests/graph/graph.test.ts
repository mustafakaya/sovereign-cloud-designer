import { describe, expect, it } from 'vitest';
import { initial, sampleDesign, type Design } from '../../src/domain/design';
import { calculate } from '../../src/domain/sizing';
import { toSolution } from '../../src/domain/solution';
import { buildGraph } from '../../src/graph/build';
import { layoutGraph } from '../../src/graph/layout';
import { SCENARIOS, computeView, scenarioAvailability } from '../../src/graph/scenarios';
import type { ArchGraph, ScenarioId } from '../../src/graph/types';

const g = (over: Partial<Design> = {}) => buildGraph({ ...initial, ...over });
const ids = (graph: ArchGraph) => new Set(graph.nodes.map((n) => n.id));
const has = (graph: ArchGraph, prefix: string) => graph.nodes.some((n) => n.id.startsWith(prefix));
const edge = (graph: ArchGraph, s: string, t: string) => graph.edges.find((e) => e.source === s && e.target === t);

describe('graph generation is reactive to the design', () => {
  it('starts minimal: control plane, platform and one reference node', () => {
    const graph = g();
    expect(has(graph, 'g.ai')).toBe(false);
    expect(has(graph, 'g.tenancy')).toBe(false);
    expect(has(graph, 'site.secondary')).toBe(false);
    expect(graph.nodes.find((n) => n.id === 'phys.nodes')?.count).toBe(1);
  });

  it('RAG introduces data sources, ingestion, embeddings, vector storage, retrieval and inference', () => {
    const graph = g({ ai: ['RAG'] });
    for (const id of ['rag.sources', 'rag.ingest', 'rag.embed', 'rag.vector', 'rag.retrieve', 'ai.model', 'ai.endpoint', 'ai.runtime', 'phys.gpu']) expect(ids(graph).has(id), id).toBe(true);
    expect(edge(graph, 'rag.sources', 'rag.ingest')?.flow).toBe('rag');
    expect(edge(graph, 'rag.retrieve', 'ai.model')?.flow).toBe('rag');
    expect(edge(graph, 'ai.runtime', 'phys.gpu')?.flow).toBe('inference');
    expect(has(graph, 'agent.')).toBe(false);
  });

  it('agentic AI introduces orchestration and tools but no RAG pipeline', () => {
    const graph = g({ ai: ['Agentic AI'] });
    expect(ids(graph).has('agent.orch')).toBe(true);
    expect(ids(graph).has('agent.tools')).toBe(true);
    expect(edge(graph, 'agent.orch', 'agent.tools')).toBeTruthy();
    expect(has(graph, 'rag.')).toBe(false);
  });

  it('does not render every AI capability for every scenario', () => {
    const graph = g({ ai: ['Speech'] });
    expect(has(graph, 'rag.')).toBe(false);
    expect(has(graph, 'agent.')).toBe(false);
    expect(ids(graph).has('sp.model')).toBe(true);
  });

  it('multi-tenancy introduces operator, zone, pool, slice and tenants without a second control plane', () => {
    const graph = g({ tenancy: 'Dedicated per tenant', tenantCount: 4 });
    for (const id of ['ten.operator', 'ten.zone', 'ten.pool', 'ten.slice', 'ten.tenants']) expect(ids(graph).has(id), id).toBe(true);
    expect(edge(graph, 'ten.operator', 'ten.zone')).toBeTruthy();
    expect(edge(graph, 'ten.slice', 'ten.tenants')).toBeTruthy();
    expect(graph.nodes.filter((n) => n.kind === 'control-plane')).toHaveLength(1);
    expect(graph.nodes.find((n) => n.id === 'ten.tenants')?.count).toBe(4);
  });

  it('DR introduces the secondary site and a labelled replication edge', () => {
    const graph = g({ dr: true, rpo: 15, rto: 90, replication: 'Synchronous' });
    expect(ids(graph).has('site.secondary')).toBe(true);
    const rep = graph.edges.find((e) => e.flow === 'replication' && e.target === 'site.secondary');
    expect(rep?.label).toContain('Synchronous');
    expect(rep?.label).toContain('RPO 15');
    expect(rep?.explanation).toContain('RTO 90');
  });

  it('OEM changes update labels without changing structure', () => {
    const a = g();
    const b = g({ oem: 'Dell', sku: 'AX-760' });
    expect(b.structureKey).toBe(a.structureKey);
    expect(b.nodes.find((n) => n.id === 'g.physical')?.sublabel).toContain('Dell AX-760');
    expect(a.nodes.find((n) => n.id === 'g.physical')?.sublabel).toContain('Reference node');
  });

  it('workload demand changes node counts', () => {
    const small = g({ vm: 40 }).nodes.find((n) => n.id === 'phys.nodes')!.count!;
    const large = g({ vm: 900 }).nodes.find((n) => n.id === 'phys.nodes')!.count!;
    expect(large).toBeGreaterThan(small);
  });

  it('uses workload settings rather than legacy service selections for VM and AKS presence', () => {
    const disabled = ids(g({ vm: 0, k8s: false, services: ['Azure Local VMs', 'AKS'] }));
    expect(disabled.has('plat.vms')).toBe(false);
    expect(disabled.has('plat.k8s')).toBe(false);
    const enabled = g({ vm: 10, k8s: true, services: [] });
    expect(ids(enabled).has('plat.vms')).toBe(true);
    expect(ids(enabled).has('plat.k8s')).toBe(true);
    expect(edge(enabled, 'app.workloads', 'plat.vms')).toBeTruthy();
    expect(edge(enabled, 'app.workloads', 'plat.k8s')).toBeTruthy();
  });

  it('connected and disconnected modes use different management planes', () => {
    const conn = g({ mode: 'Connected' });
    const disc = g({ mode: 'Disconnected' });
    expect(ids(conn).has('svc.azure-arc')).toBe(true);
    expect(ids(conn).has('ctrl.identity')).toBe(false);
    expect(ids(disc).has('ctrl.identity')).toBe(true);
    expect(ids(disc).has('svc.azure-monitor')).toBe(false);
    expect(disc.nodes.find((n) => n.id === 'ctrl.mgmt')?.count).toBeGreaterThanOrEqual(3);
    expect(edge(conn, 'g.connectivity', 'plat.instance')?.flow).toBe('management');
    expect(edge(conn, 'g.control', 'g.connectivity')?.flow).toBe('management');
    expect(disc.nodes.find((n) => n.id === 'g.control')?.parentId).toBe('site.primary');
    expect(conn.nodes.find((n) => n.id === 'g.control')?.parentId).toBe('frame.root');
    expect(edge(disc, 'ctrl.local', 'plat.instance')?.flow).toBe('management');
    expect(edge(disc, 'ctrl.local', 'ctrl.mgmt')?.label).toBe('Runs on');
  });

  it('keeps Azure services out of the datacenter and GPU hardware inside physical infrastructure', () => {
    const graph = g({ ...sampleDesign, services: [...sampleDesign.services, 'Azure Key Vault', 'Azure Backup'] });
    const parentOf = (id: string) => graph.nodes.find((n) => n.id === id)?.parentId;
    expect(parentOf('svc.azure-key-vault')).toBe('g.control');
    expect(parentOf('svc.azure-backup')).toBe('g.control');
    expect(parentOf('phys.gpu')).toBe('g.physical');
  });

  it('shows unavailable Azure services in disconnected mode as not available instead of hiding them', () => {
    const graph = g({ mode: 'Disconnected', services: ['Azure Monitor'] });
    expect(graph.nodes.find((n) => n.id === 'svc.azure-monitor')?.support).toBe('Not available');
  });

  it('excludes Defender for Cloud from disconnected diagrams but retains connected security posture', () => {
    const design = { ...initial, mode: 'Disconnected' as const, services: ['Defender for Cloud'] };
    for (const graph of [buildGraph(design), buildGraph({ ...design, solution: toSolution(design) })]) {
      expect(graph.nodes.some((n) => n.meta?.service === 'Defender for Cloud')).toBe(false);
      expect(graph.edges.some((e) => e.source.includes('defender-for-cloud') || e.target.includes('defender-for-cloud'))).toBe(false);
    }
    const connected = g({ services: ['Defender for Cloud'] });
    expect(ids(connected).has('svc.defender-for-cloud')).toBe(true);
    expect(edge(connected, 'svc.defender-for-cloud', 'plat.instance')?.label).toBe('Security posture');
  });

  it('keeps unknown model support unknown', () => {
    const graph = g({ ai: ['Speech', 'Agentic AI'], model: 'DeepSeek-V3.2', speechModel: 'Voxtral' });
    expect(graph.nodes.find((n) => n.id === 'ai.model')?.support).toBe('Unknown');
    expect(graph.nodes.find((n) => n.id === 'sp.model')?.support).toBe('Unknown');
  });
});

describe('topologies generate distinct layouts', () => {
  const topo = (t: Design['topology'], over: Partial<Design> = {}) => g({ topology: t, vm: 200, ...over });
  it('hyperconverged has one cluster and a storage pool', () => {
    const graph = topo('Hyperconverged');
    expect(ids(graph).has('phys.cluster')).toBe(true);
    expect(ids(graph).has('phys.s2d')).toBe(true);
    expect(has(graph, 'phys.rackA')).toBe(false);
  });
  it('adds a supplemental SAN attachment without changing local workload sizing', () => {
    const graph = topo('Hyperconverged', { externalStorage: true });
    expect(ids(graph).has('phys.s2d')).toBe(true);
    expect(ids(graph).has('san.array')).toBe(true);
    expect(edge(graph, 'phys.nodes', 'san.fabric')?.flow).toBe('storage');
    expect(edge(graph, 'san.fabric', 'san.array')).toBeTruthy();
    expect(graph.anchors.storage).toEqual(['phys.s2d', 'san.array']);
    expect(graph.nodes.find((n) => n.id === 'san.array')?.sublabel).toContain('sized separately');
    expect(graph.nodes.find((n) => n.id === 'phys.nodes')?.count).toBe(topo('Hyperconverged').nodes.find((n) => n.id === 'phys.nodes')?.count);
  });
  it('rack-aware has exactly two racks with an inter-rack link', () => {
    const graph = topo('Rack-aware cluster');
    expect(ids(graph).has('phys.rackA')).toBe(true);
    expect(ids(graph).has('phys.rackB')).toBe(true);
    expect(graph.nodes.filter((n) => n.kind === 'rack')).toHaveLength(2);
    expect(edge(graph, 'rackA.nodes', 'rackB.nodes')).toBeTruthy();
    const total = graph.nodes.filter((n) => /^rack[AB]\.nodes$/.test(n.id)).reduce((a, n) => a + (n.count ?? 0), 0);
    expect(total).toBe(calculate({ ...initial, topology: 'Rack-aware cluster', vm: 200 }).nodes);
  });
  it('disaggregated separates compute from external SAN', () => {
    const graph = topo('Disaggregated');
    expect(ids(graph).has('cmp.nodes')).toBe(true);
    expect(ids(graph).has('san.array')).toBe(true);
    expect(has(graph, 'phys.s2d')).toBe(false);
    expect(edge(graph, 'san.fabric', 'san.array')).toBeTruthy();
  });
  it('multi-rack has a network/SAN rack and at least three compute racks', () => {
    const graph = topo('Multi-rack');
    expect(ids(graph).has('phys.netrack')).toBe(true);
    expect(graph.nodes.filter((n) => /^phys\.rack\d+$/.test(n.id)).length).toBeGreaterThanOrEqual(3);
    expect(edge(graph, 'rack.1.nodes', 'net.agg')).toBeTruthy();
  });
  it('produces four different structures', () => {
    const keys = (['Hyperconverged', 'Rack-aware cluster', 'Disaggregated', 'Multi-rack'] as const).map((t) => topo(t).structureKey);
    expect(new Set(keys).size).toBe(4);
  });
  it('workload flow reaches compute and storage in every topology', () => {
    for (const t of ['Hyperconverged', 'Rack-aware cluster', 'Disaggregated', 'Multi-rack'] as const) {
      const graph = topo(t, { k8s: true, k8sCpu: 24, k8sRam: 96 });
      expect(graph.edges.some((e) => e.flow === 'workload' && e.source === 'app.workloads' && e.target === 'plat.vms'), t).toBe(true);
      expect(graph.edges.some((e) => e.flow === 'workload' && e.source === 'plat.vms' && graph.anchors.compute.includes(e.target)), t).toBe(true);
    }
  });
});

describe('graph integrity', () => {
  const variants: Partial<Design>[] = [
    {},
    sampleDesign,
    { ...sampleDesign, mode: 'Disconnected' },
    { ...sampleDesign, topology: 'Rack-aware cluster' },
    { ...sampleDesign, topology: 'Disaggregated', ai: ['Computer vision', 'Speech', 'Fine-tuning', 'Training', 'GPU-as-a-Service', 'Document intelligence', 'Enterprise assistant'] },
    { ...sampleDesign, topology: 'Multi-rack', vm: 2000 },
  ];
  it.each(variants.map((v, i) => [i, v] as const))('variant %i has no dangling edges, duplicate ids or orphan parents', (_i, v) => {
    const graph = g(v);
    const set = ids(graph);
    expect(set.size).toBe(graph.nodes.length);
    for (const e of graph.edges) {
      expect(set.has(e.source), e.id).toBe(true);
      expect(set.has(e.target), e.id).toBe(true);
    }
    for (const n of graph.nodes) if (n.parentId) expect(set.has(n.parentId), n.id).toBe(true);
    const roots = graph.nodes.filter((n) => !n.parentId);
    expect(roots).toHaveLength(1);
  });
});

describe('scenarios preserve architecture state', () => {
  const graph = buildGraph({ ...sampleDesign, ai: ['RAG', 'Agentic AI'], dr: true });
  const views = SCENARIOS.map((s) => [s.id, computeView(graph, s.id, {}, null)] as const);

  it('never removes components: layout covers the same node set in every scenario', () => {
    const base = layoutGraph(graph, views[0][1]).boxes;
    for (const [id, view] of views) {
      const boxes = layoutGraph(graph, view).boxes;
      expect([...boxes.keys()].sort(), id).toEqual([...base.keys()].sort());
    }
  });

  it('highlights the relevant components and relationships and dims the rest', () => {
    const ai = computeView(graph, 'ai', {}, null);
    expect(ai.emphasis.get('rag.embed')).toBe('focus');
    expect(ai.emphasis.get('phys.gpu')).toBe('focus');
    expect(ai.emphasis.get('g.tenancy')).toBe('dim');
    expect(ai.edges.find((e) => e.edge.flow === 'rag')?.emphasis).toBe('active');
    expect(ai.edges.find((e) => e.edge.flow === 'replication')?.emphasis).toBe('dim');
    expect(ai.detail.get('rag.embed')).toBe('expanded');
    expect(ai.focusIds.length).toBeGreaterThan(0);
  });

  it('infrastructure and DR scenarios focus their own layers', () => {
    const infra = computeView(graph, 'infrastructure', {}, null);
    expect(infra.emphasis.get('phys.nodes')).toBe('focus');
    expect(infra.edges.find((e) => e.edge.flow === 'storage')?.emphasis).toBe('active');
    const dr = computeView(graph, 'dr', {}, null);
    expect(dr.emphasis.get('dr.nodes')).toBe('focus');
    expect(dr.edges.find((e) => e.edge.flow === 'replication')?.emphasis).toBe('active');
  });

  it('hides governance and storage relationships in Overview and restores everything when returning', () => {
    const overview = computeView(graph, 'overview', {}, null);
    expect(overview.edges.find((e) => e.edge.flow === 'storage')?.emphasis).toBe('hidden');
    expect([...overview.emphasis.values()].every((e) => e === 'normal')).toBe(true);
    const again = computeView(graph, 'overview', {}, null);
    expect(layoutGraph(graph, again).boxes.size).toBe(layoutGraph(graph, overview).boxes.size);
  });

  it('collapsing a layer keeps its relationships by re-routing them to the layer header', () => {
    const view = computeView(graph, 'overview', { platform: 'collapsed' }, null);
    expect(view.hidden.has('plat.instance')).toBe(true);
    const mgmt = view.edges.find((e) => e.edge.flow === 'management');
    expect(mgmt?.target).toBe('g.platform');
    const boxes = layoutGraph(graph, view).boxes;
    expect(boxes.has('plat.instance')).toBe(false);
    expect(boxes.get('g.platform')?.h).toBeLessThan(40);
  });

  it('selecting a node activates its flows and dims unrelated nodes', () => {
    const view = computeView(graph, 'overview', {}, { type: 'node', id: 'ai.runtime' });
    expect(view.emphasis.get('ai.runtime')).toBe('focus');
    expect(view.edges.find((e) => e.edge.flow === 'inference')?.emphasis).toBe('active');
    expect(view.emphasis.get('dr.nodes')).toBe('dim');
  });

  it('reports missing features for scenarios that need them', () => {
    expect(scenarioAvailability('ai', initial).ok).toBe(false);
    expect(scenarioAvailability('dr', initial).section).toBe('bcdr');
    expect(scenarioAvailability('ai', { ...initial, ai: ['RAG'] }).ok).toBe(true);
    expect(scenarioAvailability('overview' as ScenarioId, initial).ok).toBe(true);
  });
});

describe('layout', () => {
  it('contains the disconnected management plane and its hosts in every scenario', () => {
    const graph = g({ ...sampleDesign, mode: 'Disconnected', managementNodes: 5 });
    expect(graph.nodes.find((n) => n.id === 'ctrl.mgmt')?.count).toBe(5);
    for (const scenario of SCENARIOS) {
      const { boxes } = layoutGraph(graph, computeView(graph, scenario.id, {}, null));
      const site = boxes.get('site.primary')!;
      for (const id of ['g.control', 'ctrl.dependencies', 'ctrl.hosting', 'ctrl.local', 'ctrl.mgmt']) {
        const box = boxes.get(id)!;
        expect(box.x, `${scenario.id}: ${id}`).toBeGreaterThan(site.x);
        expect(box.y, `${scenario.id}: ${id}`).toBeGreaterThan(site.y);
        expect(box.x + box.w, `${scenario.id}: ${id}`).toBeLessThan(site.x + site.w);
        expect(box.y + box.h, `${scenario.id}: ${id}`).toBeLessThan(site.y + site.h);
      }
    }
    const collapsed = computeView(graph, 'overview', { control: 'collapsed' }, null);
    expect(collapsed.hidden.has('ctrl.local')).toBe(true);
    expect(collapsed.hidden.has('ctrl.mgmt')).toBe(true);
    expect(collapsed.edges.find((e) => e.edge.target === 'plat.instance')?.source).toBe('g.control');
  });

  it('lays out groups containing their children without overlap between siblings', () => {
    const graph = g({ ...sampleDesign, ai: ['RAG', 'Agentic AI'] });
    const view = computeView(graph, 'overview', {}, null);
    const { boxes } = layoutGraph(graph, view);
    for (const n of graph.nodes) {
      const b = boxes.get(n.id)!;
      expect(b, n.id).toBeTruthy();
      if (n.parentId) {
        const p = boxes.get(n.parentId)!;
        expect(b.x, n.id).toBeGreaterThanOrEqual(p.x - 0.5);
        expect(b.y, n.id).toBeGreaterThanOrEqual(p.y - 0.5);
        expect(b.x + b.w, n.id).toBeLessThanOrEqual(p.x + p.w + 0.5);
        expect(b.y + b.h, n.id).toBeLessThanOrEqual(p.y + p.h + 0.5);
      }
    }
    const control = boxes.get('g.control')!;
    const primary = boxes.get('site.primary')!;
    expect(primary.y).toBeGreaterThan(control.y + control.h);
  });

  it('places the secondary datacenter beside the primary, not below it', () => {
    const graph = g({ ...sampleDesign });
    const { boxes } = layoutGraph(graph, computeView(graph, 'overview', {}, null));
    expect(boxes.get('site.secondary')!.x).toBeGreaterThan(boxes.get('site.primary')!.x + boxes.get('site.primary')!.w);
  });

  it('fits a typical full design within a desktop-friendly aspect at overview detail', () => {
    const graph = g({ ...sampleDesign, ai: ['RAG', 'Agentic AI'] });
    const { bounds } = layoutGraph(graph, computeView(graph, 'overview', {}, null));
    expect(bounds.w).toBeLessThan(1900);
    expect(bounds.h).toBeLessThan(1170);
  });
});
