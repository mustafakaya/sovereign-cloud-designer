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
