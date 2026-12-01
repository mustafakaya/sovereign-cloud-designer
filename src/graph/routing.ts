import type { ArchGraph } from './types';
import type { Box } from './layout';
import { edgeSides } from './layout';
import type { EdgeView } from './scenarios';

export interface Pt {
  x: number;
  y: number;
}
export type Handle = 'b' | 't' | 'l' | 'r';
export interface Route {
  sourceHandle: Handle;
  targetHandle: Handle;
  /** Explicit polyline in flow coordinates. When absent the default smooth-step path is used. */
  points?: Pt[];
  /** Approximate length, used to decide whether a label fits. */
  length: number;
  /** Preferred label anchor; defaults to the middle of the longest segment. */
  labelAt?: Pt;
}

const GUTTER = 22;
const LANE = 12;

const mid = (b: Box, side: Handle): Pt =>
  side === 'b' ? { x: b.x + b.w / 2, y: b.y + b.h } : side === 't' ? { x: b.x + b.w / 2, y: b.y } : side === 'l' ? { x: b.x, y: b.y + b.h / 2 } : { x: b.x + b.w, y: b.y + b.h / 2 };

const polyLength = (pts: Pt[]) => pts.slice(1).reduce((a, p, i) => a + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0);

/**
 * Chooses connection geometry. Long relationships (management, governance, AI-to-GPU, replication) run through
 * the gutters beside the datacenter instead of cutting through the layers in between.
 */
export function routeEdges(graph: ArchGraph, views: EdgeView[], boxes: Map<string, Box>): Map<string, Route> {
  const layerOf = new Map(graph.nodes.map((n) => [n.id, n.layer]));
  const routes = new Map<string, Route>();
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  let ctrlLane = 0;
  // Management takes the lane closest to the datacenter.
  const ordered = [...views].sort((a, b) => Number(b.edge.flow === 'management') - Number(a.edge.flow === 'management'));

  for (const ev of ordered) {
    const node = byId.get(ev.target) ?? byId.get(ev.source);
    const prefix = node?.meta?.clusterId ? `${node.meta.siteId}/${node.meta.clusterId}/` : '';
    const site = boxes.get(prefix + 'site.primary');
    const localControl = byId.get(prefix + 'g.control')?.parentId === prefix + 'site.primary';
    const upper = (layer: string | undefined) => (layer === 'connectivity' ? boxes.get(prefix + 'g.connectivity') : layer === 'control' ? boxes.get(prefix + 'g.control') : undefined);
    const s = boxes.get(ev.source);
    const t = boxes.get(ev.target);
    if (!s || !t) continue;
    const sl = layerOf.get(ev.source);
    const tl = layerOf.get(ev.target);
    let route: Route | undefined;

    if (ev.edge.flow === 'replication') {
      const a = mid(s, 'r');
      const b = mid(t, 'l');
      route = { sourceHandle: 'r', targetHandle: 'l', points: [a, { x: b.x, y: a.y }].concat(b.y === a.y ? [] : [b]), length: Math.abs(b.x - a.x) };
    } else if (site && upper(sl) && tl === 'platform') {
      const ref = upper(sl)!;
      const internal = localControl && sl === 'control';
      const gx = internal ? site.x + 4 + ctrlLane * 3 : site.x - GUTTER - ctrlLane * LANE;
      const y1 = ref.y + ref.h + (internal ? 5 : 14 + ctrlLane * 5);
      ctrlLane++;
      const a = mid(s, 'b');
      const b = mid(t, 'l');
      const pts = [a, { x: a.x, y: y1 }, { x: gx, y: y1 }, { x: gx, y: b.y }, b];
      route = { sourceHandle: 'b', targetHandle: 'l', points: pts, length: polyLength(pts), labelAt: ev.edge.flow === 'management' ? { x: gx + 120, y: y1 } : undefined };
    } else if (site && sl === 'platform' && upper(tl)) {
      const ref = upper(tl)!;
      const internal = localControl && tl === 'control';
      const gx = internal ? site.x + 4 + ctrlLane * 3 : site.x - GUTTER - ctrlLane * LANE;
      const y1 = ref.y + ref.h + (internal ? 5 : 14 + ctrlLane * 5);
      ctrlLane++;
      const a = mid(s, 'l');
      const b = mid(t, 'b');
      const pts = [a, { x: gx, y: a.y }, { x: gx, y: y1 }, { x: b.x, y: y1 }, b];
      route = { sourceHandle: 'l', targetHandle: 'b', points: pts, length: polyLength(pts) };
    } else if (site && byId.get(ev.target)?.kind === 'gpu' && sl === 'ai') {
      const gx = site.x + site.w + 14;
      const a = mid(s, 't');
      const b = mid(t, 'r');
      const pts = [a, { x: a.x, y: a.y - 12 }, { x: gx, y: a.y - 12 }, { x: gx, y: b.y }, b];
      route = { sourceHandle: 't', targetHandle: 'r', points: pts, length: polyLength(pts), labelAt: { x: gx, y: a.y - 12 + (b.y - a.y + 12) * 0.78 } };
    }

    if (!route) {
      const sides = edgeSides(s, t);
      const a = mid(s, sides.sourceHandle);
      const b = mid(t, sides.targetHandle);
      route = { ...sides, length: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) };
    }
    routes.set(ev.edge.id, route);
  }
  return routes;
}

export function roundedPath(pts: Pt[], radius = 12): string {
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    if (!next) {
      d += ` L ${cur.x} ${cur.y}`;
      break;
    }
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    const p1 = { x: cur.x - ((cur.x - prev.x) / d1) * r, y: cur.y - ((cur.y - prev.y) / d1) * r };
    const p2 = { x: cur.x + ((next.x - cur.x) / d2) * r, y: cur.y + ((next.y - cur.y) / d2) * r };
    d += ` L ${p1.x} ${p1.y} Q ${cur.x} ${cur.y} ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Midpoint of the longest segment: where the label sits so it never lands on a corner. */
export function labelPoint(pts: Pt[]): Pt {
  let best = { len: -1, p: pts[0] };
  for (let i = 1; i < pts.length; i++) {
    const len = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
    if (len > best.len) best = { len, p: { x: (pts[i].x + pts[i - 1].x) / 2, y: (pts[i].y + pts[i - 1].y) / 2 } };
  }
  return best.p;
}
