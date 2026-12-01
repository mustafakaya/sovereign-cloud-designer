import type { Design } from '../domain/design';
import type { ArchEdge, ArchGraph, ArchNode, FlowId, LayerId, ScenarioId } from './types';

export type LayerMode = 'expanded' | 'summary' | 'collapsed';
export type EdgeEmphasis = 'active' | 'normal' | 'dim' | 'hidden';
export type NodeEmphasis = 'focus' | 'normal' | 'dim';
export type Selection = { type: 'node' | 'edge' | 'flow'; id: string } | null;

export interface ScenarioDef {
  id: ScenarioId;
  label: string;
  description: string;
  focusLayers: LayerId[];
  expandLayers: LayerId[];
  highlight: FlowId[];
  /** Flows drawn (subtly) in every scenario. Others appear only when highlighted. */
  baseline: FlowId[];
}

const BASELINE: FlowId[] = ['management', 'workload', 'inference', 'rag', 'agent', 'aipipeline', 'tenancy', 'replication'];
/** Long cross-layer flows stay present but faint in Overview so they do not compete with the layers. */
const QUIET: FlowId[] = ['workload'];

export const SCENARIOS: ScenarioDef[] = [
  { id: 'overview', label: 'Overview', description: 'The complete conceptual architecture.', focusLayers: [], expandLayers: [], highlight: [], baseline: BASELINE },
  { id: 'ai', label: 'Sovereign AI', description: 'Model serving, pipelines and GPU infrastructure.', focusLayers: ['ai'], expandLayers: ['ai', 'physical'], highlight: ['inference', 'rag', 'agent', 'aipipeline'], baseline: BASELINE },
  { id: 'tenancy', label: 'Multi-tenancy', description: 'Operator boundary to tenant workloads.', focusLayers: ['tenancy', 'platform'], expandLayers: ['tenancy', 'platform'], highlight: ['tenancy'], baseline: BASELINE },
  { id: 'infrastructure', label: 'Infrastructure', description: 'Topology, racks, nodes, storage and network.', focusLayers: ['platform', 'physical'], expandLayers: ['platform', 'physical'], highlight: ['workload', 'storage'], baseline: BASELINE },
  { id: 'security', label: 'Security', description: 'Identity, policy, protection, connectivity path and trust boundaries.', focusLayers: ['control', 'connectivity'], expandLayers: ['control', 'connectivity', 'services'], highlight: ['governance', 'management'], baseline: BASELINE },
  { id: 'dr', label: 'Disaster Recovery', description: 'Secondary site, replication and recovery capacity.', focusLayers: ['secondary', 'physical'], expandLayers: ['secondary', 'physical'], highlight: ['replication'], baseline: BASELINE },
];

export const scenarioDef = (id: ScenarioId) => SCENARIOS.find((s) => s.id === id)!;

export interface ScenarioAvailability {
  ok: boolean;
  message: string;
  /** Config accordion section to open so the user can enable the missing feature. */
  section?: string;
}

export function scenarioAvailability(id: ScenarioId, d: Design): ScenarioAvailability {
  if (d.solution) {
    const clusters = d.solution.sites.flatMap((s) => s.clusters);
    if (id === 'ai' && !clusters.some((c) => c.aiWorkloads.length)) return { ok: false, message: 'No AI workload is assigned.', section: 'ai' };
    if (id === 'dr' && !d.solution.recovery.length) return { ok: false, message: 'No recovery allocation is configured.', section: 'bcdr' };
    return { ok: true, message: '' };
  }
  if (id === 'ai' && !d.ai.length) return { ok: false, message: 'No AI scenario is selected yet. Choose RAG, agentic AI or another scenario to introduce the AI architecture.', section: 'ai' };
  if (id === 'tenancy' && d.tenancy === 'Single tenant') return { ok: false, message: 'Multi-tenancy is not enabled. Choose a tenant isolation model to introduce operator boundaries, pools and slices.', section: 'tenancy' };
  if (id === 'dr' && !d.dr) return { ok: false, message: 'Disaster recovery is off. Enable it to introduce the secondary datacenter and replication.', section: 'bcdr' };
  return { ok: true, message: '' };
}

export interface EdgeView {
  edge: ArchEdge;
  source: string;
  target: string;
  emphasis: EdgeEmphasis;
  showLabel: boolean;
}

export interface ViewState {
  scenario: ScenarioId;
  layerMode: Record<LayerId, LayerMode>;
  detail: Map<string, 'summary' | 'expanded'>;
  emphasis: Map<string, NodeEmphasis>;
  hidden: Set<string>;
  collapsed: Set<string>;
  edges: EdgeView[];
  focusIds: string[];
  selectedIds: Set<string>;
}

const LAYERS: LayerId[] = ['site', 'control', 'connectivity', 'ai', 'services', 'tenancy', 'platform', 'physical', 'secondary'];

export function computeView(graph: ArchGraph, scenario: ScenarioId, overrides: Partial<Record<LayerId, LayerMode>>, selection: Selection, groups: Record<string, LayerMode> = {}): ViewState {
  const def = scenarioDef(scenario);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const children = new Map<string, ArchNode[]>();
  for (const n of graph.nodes) if (n.parentId) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);

  const leaves = graph.nodes.filter((n) => n.render !== 'group' && n.render !== 'frame');
  const autoExpand = scenario === 'overview' && leaves.length <= 22;
  const layerMode = {} as Record<LayerId, LayerMode>;
  for (const l of LAYERS) layerMode[l] = overrides[l] ?? (autoExpand || def.expandLayers.includes(l) ? 'expanded' : 'summary');

  const headOf = (node: ArchNode) => {
    let head: ArchNode | undefined = node;
    while (head && !head.collapsible) head = head.parentId ? byId.get(head.parentId) : undefined;
    return head;
  };
  const modeOf = (node: ArchNode) => groups[headOf(node)?.id ?? ''] ?? layerMode[node.layer];
  const hidden = new Set<string>();
  const collapsed = new Set<string>();
  for (const n of graph.nodes) {
    if (modeOf(n) !== 'collapsed' || !headOf(n)) continue;
    if (headOf(n)?.id === n.id) collapsed.add(n.id);
    else hidden.add(n.id);
  }
  const effective = (id: string): string => {
    if (!hidden.has(id)) return id;
    let node = byId.get(id);
    while (node?.parentId) {
      node = byId.get(node.parentId);
      if (node?.collapsible && collapsed.has(node.id)) return node.id;
    }
    return id;
  };

  const detail = new Map<string, 'summary' | 'expanded'>();
  for (const n of graph.nodes) detail.set(n.id, modeOf(n) === 'expanded' ? 'expanded' : 'summary');

  // Selection neighbourhood: everything on the flows that touch the selected node, edge or flow.
  const selected = new Set<string>();
  const activeEdgeIds = new Set<string>();
  if (selection) {
    const activeFlows = new Set<FlowId>();
    if (selection.type === 'node') {
      selected.add(selection.id);
      for (const e of graph.edges) if (e.source === selection.id || e.target === selection.id) activeFlows.add(e.flow);
    } else if (selection.type === 'edge') {
      const e = graph.edges.find((x) => x.id === selection.id);
      if (e) activeFlows.add(e.flow);
    } else {
      activeFlows.add(selection.id as FlowId);
    }
    for (const e of graph.edges) {
      if (!activeFlows.has(e.flow)) continue;
      activeEdgeIds.add(e.id);
      selected.add(e.source);
      selected.add(e.target);
    }
  }

  const focusLayers = new Set(def.focusLayers);
  const leafFocus = (n: ArchNode) => focusLayers.has(n.layer) || !!n.focusIn?.includes(scenario);
  const emphasis = new Map<string, NodeEmphasis>();
  const anyDescendantFocus = (id: string): boolean => (children.get(id) ?? []).some((c) => (c.render === 'group' || c.render === 'frame' ? anyDescendantFocus(c.id) || leafFocus(c) : leafFocus(c)));
  for (const n of graph.nodes) {
    if (n.render === 'frame') {
      emphasis.set(n.id, 'normal');
      continue;
    }
    let e: NodeEmphasis;
    if (selection) {
      const related = selected.has(n.id) || (n.render === 'group' && [...selected].some((s) => isAncestor(byId, n.id, s)));
      e = related ? 'focus' : 'dim';
    } else if (scenario === 'overview') e = 'normal';
    else if (n.render === 'group') e = leafFocus(n) || anyDescendantFocus(n.id) ? 'focus' : 'dim';
    else e = leafFocus(n) ? 'focus' : 'dim';
    emphasis.set(n.id, e);
  }

  const seen = new Set<string>();
  const edges: EdgeView[] = [];
  for (const edge of graph.edges) {
    const source = effective(edge.source);
    const target = effective(edge.target);
    if (source === target) continue;
    const key = `${source}>${target}:${edge.flow}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let em: EdgeEmphasis;
    if (selection) em = activeEdgeIds.has(edge.id) ? 'active' : def.baseline.includes(edge.flow) ? 'dim' : 'hidden';
    else if (def.highlight.includes(edge.flow)) em = 'active';
    else if (def.baseline.includes(edge.flow)) em = scenario === 'overview' ? (QUIET.includes(edge.flow) ? 'dim' : 'normal') : 'dim';
    else em = 'hidden';
    edges.push({ edge, source, target, emphasis: em, showLabel: em === 'active' || (!!edge.alwaysLabel && em === 'normal') });
  }

  let focusIds: string[] = [];
  if (scenario !== 'overview') {
    focusIds = graph.nodes
      .filter((n) => !hidden.has(n.id) && n.render !== 'frame' && (n.collapsible ? focusLayers.has(n.layer) : n.render !== 'group' && !!n.focusIn?.includes(scenario)))
      .map((n) => n.id);
  }
  return { scenario, layerMode, detail, emphasis, hidden, collapsed, edges, focusIds, selectedIds: selected };
}

function isAncestor(byId: Map<string, ArchNode>, ancestor: string, id: string): boolean {
  const parent = byId.get(id)?.parentId;
  if (!parent) return false;
  return parent === ancestor || isAncestor(byId, ancestor, parent);
}
