import { describe, expect, it } from 'vitest';
import { initial, sampleDesign } from '../../src/domain/design';
import { buildGraph } from '../../src/graph/build';
import { layoutGraph } from '../../src/graph/layout';
import { roundedPath, routeEdges } from '../../src/graph/routing';
import { computeView } from '../../src/graph/scenarios';

const setup = (over = {}, scenario: Parameters<typeof computeView>[1] = 'security') => {
  const graph = buildGraph({ ...sampleDesign, ...over });
  const view = computeView(graph, scenario, {}, null);
  const { boxes } = layoutGraph(graph, view);
  const visible = view.edges.filter((e) => e.emphasis !== 'hidden');
  return { graph, boxes, routes: routeEdges(graph, visible, boxes), visible };
};

describe('edge routing', () => {
  const crossing = (visible: ReturnType<typeof setup>['visible']) =>
    visible.filter((e) => (e.edge.flow === 'management' || e.edge.flow === 'governance') && (e.target === 'plat.instance' || e.source === 'plat.instance'));

  it('routes management and governance through the gutter left of the datacenter, never through the layers', () => {
    const { boxes, routes, visible } = setup();
    const site = boxes.get('site.primary')!;
    const control = crossing(visible);
    expect(control.length).toBeGreaterThan(3);
    for (const ev of control) {
      const pts = routes.get(ev.edge.id)!.points!;
      expect(pts, ev.edge.id).toBeTruthy();
      const gutter = pts.filter((p) => p.x < site.x);
      expect(gutter.length, ev.edge.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('gives each control-plane edge its own lane', () => {
    const { routes, visible } = setup();
    const lanes = crossing(visible).map((e) => Math.min(...routes.get(e.edge.id)!.points!.map((p) => p.x)));
    expect(new Set(lanes).size).toBe(lanes.length);
  });

  it('keeps disconnected control-plane routes inside the sovereign datacenter', () => {
    const { boxes, routes, visible } = setup({ mode: 'Disconnected' });
    const site = boxes.get('site.primary')!;
    const control = crossing(visible);
    expect(control.length).toBeGreaterThan(3);
    for (const ev of control) {
      const pts = routes.get(ev.edge.id)!.points!;
      expect(pts, ev.edge.id).toBeTruthy();
      for (const p of pts) {
        expect(p.x, ev.edge.id).toBeGreaterThanOrEqual(site.x);
        expect(p.x, ev.edge.id).toBeLessThanOrEqual(site.x + site.w);
        expect(p.y, ev.edge.id).toBeGreaterThanOrEqual(site.y);
        expect(p.y, ev.edge.id).toBeLessThanOrEqual(site.y + site.h);
      }
    }
  });

  it('draws replication as a straight line between the two datacenters', () => {
    const { boxes, routes, visible } = setup({ dr: true }, 'dr');
    const rep = visible.find((e) => e.edge.flow === 'replication')!;
    const pts = routes.get(rep.edge.id)!.points!;
    const a = boxes.get('site.primary')!;
    const b = boxes.get('site.secondary')!;
    expect(pts[0].x).toBeCloseTo(a.x + a.w);
    expect(pts[pts.length - 1].x).toBeCloseTo(b.x);
    expect(pts[0].y).toBeCloseTo(pts[pts.length - 1].y);
  });

  it('routes AI-to-GPU relationships through the right gutter', () => {
    const { boxes, routes, visible } = setup({ ai: ['RAG'] }, 'ai');
    const site = boxes.get('site.primary')!;
    const gpu = visible.find((e) => e.edge.target === 'phys.gpu')!;
    const pts = routes.get(gpu.edge.id)!.points!;
    expect(Math.max(...pts.map((p) => p.x))).toBeGreaterThan(site.x + site.w);
  });

  it('falls back to side-based handles for local relationships', () => {
    const { routes, visible } = setup({ ai: ['RAG'] }, 'ai');
    const local = visible.find((e) => e.edge.source === 'ai.app' && e.edge.target === 'ai.endpoint')!;
    const r = routes.get(local.edge.id)!;
    expect(r.points).toBeUndefined();
    expect([r.sourceHandle, r.targetHandle]).toEqual(['r', 'l']);
  });

  it('builds rounded polylines that end at the last point', () => {
    const d = roundedPath([{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 80, y: 50 }]);
    expect(d.startsWith('M 0 0')).toBe(true);
    expect(d).toContain('Q 0 50');
    expect(d.endsWith('L 80 50')).toBe(true);
  });

  it('works for a minimal design', () => {
    const graph = buildGraph(initial);
    const view = computeView(graph, 'overview', {}, null);
    const { boxes } = layoutGraph(graph, view);
    const routes = routeEdges(graph, view.edges, boxes);
    expect(routes.size).toBeGreaterThan(0);
  });
});
