import type { ArchGraph, ArchNode, LayoutSpec } from './types';
import type { ViewState } from './scenarios';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HEADER = 28;
const COLLAPSED_W = 240;
const DEFAULTS: Required<LayoutSpec> = { dir: 'column', cols: 1, gap: 10, pad: 10, align: 'center', justify: 'center' };

export function leafSize(n: ArchNode, expanded: boolean): { w: number; h: number } {
  switch (n.render) {
    case 'chip':
      return expanded ? { w: 172, h: 90 + (n.badges?.length ? 18 : 0) } : { w: 150, h: 48 };
    case 'stack': {
      if (!expanded) return { w: 164, h: 50 };
      const tiles = Math.min(n.count ?? 0, 12);
      return { w: 236, h: 62 + Math.ceil(tiles / 6) * 30 + ((n.count ?? 0) > 12 ? 16 : 0) };
    }
    case 'tenants': {
      if (!expanded) return { w: 164, h: 50 };
      const rows = Math.ceil(Math.min(n.count ?? 0, 4) / 2);
      return { w: 216, h: 66 + rows * 34 };
    }
    default:
      return { w: 120, h: 44 };
  }
}

/**
 * Deterministic nested box layout. Group sizes are measured bottom-up and then positioned top-down;
 * groups stretch on the cross axis so layers form clean bands. Scenario emphasis changes the level of
 * detail (and therefore size) of nodes, so the result is recomputed per scenario; it is cheap and pure.
 */
export function layoutGraph(graph: ArchGraph, view: ViewState): { boxes: Map<string, Box>; bounds: Box } {
  const children = new Map<string, ArchNode[]>();
  for (const n of graph.nodes) {
    if (view.hidden.has(n.id)) continue;
    if (n.parentId) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  }
  const spec = (n: ArchNode): Required<LayoutSpec> => ({ ...DEFAULTS, ...(n.layout ?? {}), pad: n.layout?.pad ?? (n.render === 'frame' ? 0 : DEFAULTS.pad) });
  const header = (n: ArchNode) => (n.render === 'group' ? HEADER : 0);
  const isContainer = (n: ArchNode) => n.render === 'group' || n.render === 'frame';

  const sizes = new Map<string, { w: number; h: number }>();
  const measure = (n: ArchNode): { w: number; h: number } => {
    const cached = sizes.get(n.id);
    if (cached) return cached;
    let size: { w: number; h: number };
    if (!isContainer(n)) size = leafSize(n, view.detail.get(n.id) === 'expanded');
    else if (view.collapsed.has(n.id)) size = { w: COLLAPSED_W, h: HEADER };
    else {
      const s = spec(n);
      const kids = (children.get(n.id) ?? []).map((k) => ({ k, s: measure(k) }));
      const minHeaderW = n.render === 'group' ? Math.min(460, n.label.length * 7 + 48) : 0;
      if (!kids.length) size = { w: Math.max(minHeaderW, 2 * s.pad), h: header(n) + 2 * s.pad };
      else if (s.dir === 'row') {
        size = {
          w: kids.reduce((a, x) => a + x.s.w, 0) + s.gap * (kids.length - 1) + 2 * s.pad,
          h: Math.max(...kids.map((x) => x.s.h)) + header(n) + 2 * s.pad,
        };
      } else if (s.dir === 'column') {
        size = {
          w: Math.max(...kids.map((x) => x.s.w)) + 2 * s.pad,
          h: kids.reduce((a, x) => a + x.s.h, 0) + s.gap * (kids.length - 1) + header(n) + 2 * s.pad,
        };
      } else {
        const cols = Math.max(1, Math.min(s.cols, kids.length));
        const { colW, rowH } = gridDims(kids.map((x) => x.s), cols);
        size = {
          w: colW.reduce((a, b) => a + b, 0) + s.gap * (cols - 1) + 2 * s.pad,
          h: rowH.reduce((a, b) => a + b, 0) + s.gap * (rowH.length - 1) + header(n) + 2 * s.pad,
        };
      }
      size.w = Math.max(size.w, minHeaderW);
    }
    sizes.set(n.id, size);
    return size;
  };

  const boxes = new Map<string, Box>();
  const place = (n: ArchNode, x: number, y: number, w: number, h: number) => {
    boxes.set(n.id, { x, y, w, h });
    if (!isContainer(n) || view.collapsed.has(n.id)) return;
    const s = spec(n);
    const kids = children.get(n.id) ?? [];
    if (!kids.length) return;
    const ix = x + s.pad;
    const iy = y + header(n) + s.pad;
    const iw = w - 2 * s.pad;
    const ih = h - header(n) - 2 * s.pad;
    const weight = (k: ArchNode) => (isContainer(k) ? (k.grow ?? 1) : 0);

    if (s.dir === 'row') {
      const natural = kids.reduce((a, k) => a + measure(k).w, 0) + s.gap * (kids.length - 1);
      const extra = Math.max(0, iw - natural);
      const totalWeight = kids.reduce((a, k) => a + weight(k), 0);
      let cx = ix + (totalWeight === 0 && s.justify === 'center' ? extra / 2 : 0);
      for (const k of kids) {
        const m = measure(k);
        const kw = m.w + (totalWeight ? (extra * weight(k)) / totalWeight : 0);
        if (isContainer(k)) place(k, cx, iy, kw, ih);
        else place(k, cx, s.align === 'start' ? iy : iy + (ih - m.h) / 2, kw, m.h);
        cx += kw + s.gap;
      }
    } else if (s.dir === 'column') {
      let cy = iy;
      for (const k of kids) {
        const m = measure(k);
        if (isContainer(k)) place(k, ix, cy, iw, m.h);
        else place(k, ix + (iw - m.w) / 2, cy, m.w, m.h);
        cy += m.h + s.gap;
      }
    } else {
      const cols = Math.max(1, Math.min(s.cols, kids.length));
      const { colW, rowH } = gridDims(kids.map((k) => measure(k)), cols);
      const natural = colW.reduce((a, b) => a + b, 0) + s.gap * (cols - 1);
      const extra = Math.max(0, iw - natural) / cols;
      let cy = iy;
      for (let r = 0; r < rowH.length; r++) {
        let cx = ix;
        for (let c = 0; c < cols; c++) {
          const k = kids[r * cols + c];
          const cw = colW[c] + extra;
          if (k) {
            const m = measure(k);
            if (isContainer(k)) place(k, cx, cy, cw, rowH[r]);
            else place(k, cx + (cw - m.w) / 2, cy + (rowH[r] - m.h) / 2, m.w, m.h);
          }
          cx += cw + s.gap;
        }
        cy += rowH[r] + s.gap;
      }
    }
  };

  const root = graph.nodes.find((n) => !n.parentId)!;
  const rs = measure(root);
  place(root, 0, 0, rs.w, rs.h);
  return { boxes, bounds: { x: 0, y: 0, w: rs.w, h: rs.h } };
}

function gridDims(sizes: { w: number; h: number }[], cols: number) {
  const rows = Math.ceil(sizes.length / cols);
  const colW = Array<number>(cols).fill(0);
  const rowH = Array<number>(rows).fill(0);
  sizes.forEach((s, i) => {
    colW[i % cols] = Math.max(colW[i % cols], s.w);
    rowH[Math.floor(i / cols)] = Math.max(rowH[Math.floor(i / cols)], s.h);
  });
  return { colW, rowH };
}

export function unionBox(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const r = Math.max(...boxes.map((b) => b.x + b.w));
  const bt = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: r - x, h: bt - y };
}

/** Picks connection sides from the relative geometry of two boxes. */
export function edgeSides(s: Box, t: Box): { sourceHandle: 'b' | 't' | 'l' | 'r'; targetHandle: 'b' | 't' | 'l' | 'r' } {
  if (t.y >= s.y + s.h - 4) return { sourceHandle: 'b', targetHandle: 't' };
  if (t.y + t.h <= s.y + 4) return { sourceHandle: 't', targetHandle: 'b' };
  return t.x + t.w / 2 >= s.x + s.w / 2 ? { sourceHandle: 'r', targetHandle: 'l' } : { sourceHandle: 'l', targetHandle: 'r' };
}
