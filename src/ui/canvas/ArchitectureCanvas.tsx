import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionMode, MarkerType, ReactFlow, ReactFlowProvider, getViewportForBounds, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useArchitecture } from '../../state/useArchitecture';
import { useDesign } from '../../state/designStore';
import { useUi } from '../../state/uiStore';
import { unionBox } from '../../graph/layout';
import { routeEdges } from '../../graph/routing';
import { scenarioAvailability } from '../../graph/scenarios';
import { FLOW_META } from '../../graph/types';
import { edgeTypes, type ArchRfEdge } from './edges';
import { nodeTypes, type ArchRfNode } from './nodes';
import { Outline } from './Outline';
import type { Design } from '../../domain/design';

const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const ENABLE: Record<string, { label: string; patch: Partial<Design> }> = {
  ai: { label: 'Add RAG scenario', patch: { ai: ['RAG'] } },
  tenancy: { label: 'Enable dedicated tenancy', patch: { tenancy: 'Dedicated per tenant', tenantCount: 3 } },
  dr: { label: 'Enable disaster recovery', patch: { dr: true } },
};

function Canvas() {
  const { design, graph, view, layout, selection, scenario } = useArchitecture();
  const select = useUi((s) => s.select);
  const outline = useUi((s) => s.outline);
  const setOutline = useUi((s) => s.setOutline);
  const openSection = useUi((s) => s.openSection);
  const patch = useDesign((s) => s.patch);
  const siteFocus = useUi((s) => s.siteFocus);
  const setSiteFocus = useUi((s) => s.setSiteFocus);
  const rf = useReactFlow();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [legendOpen, setLegendOpen] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: Math.round(el.clientWidth / 24) * 24, h: Math.round(el.clientHeight / 24) * 24 }));
    ro.observe(el);
    setSize({ w: Math.round(el.clientWidth / 24) * 24, h: Math.round(el.clientHeight / 24) * 24 });
    return () => ro.disconnect();
  }, [outline]);

  const depth = useMemo(() => {
    const parent = new Map(graph.nodes.map((n) => [n.id, n.parentId]));
    const d = (id: string): number => (parent.get(id) ? 1 + d(parent.get(id)!) : 0);
    return d;
  }, [graph]);

  const nodes = useMemo<ArchRfNode[]>(() => {
    const out: ArchRfNode[] = [];
    for (const n of graph.nodes) {
      const box = layout.boxes.get(n.id);
      if (!box || n.render === 'frame') continue;
      const isGroup = n.render === 'group';
      out.push({
        id: n.id,
        type: n.render,
        position: { x: box.x, y: box.y },
        width: box.w,
        height: box.h,
        style: { width: box.w, height: box.h },
        zIndex: isGroup ? depth(n.id) - 12 : 100,
        draggable: false,
        connectable: false,
        selectable: true,
        ariaLabel: `${n.label}${n.sublabel ? '. ' + n.sublabel : ''}${n.support ? '. Supportability: ' + n.support : ''}`,
        data: {
          node: n,
          emphasis: view.emphasis.get(n.id) ?? 'normal',
          expanded: view.detail.get(n.id) === 'expanded',
          selected: selection?.type === 'node' && selection.id === n.id,
          collapsed: view.collapsed.has(n.id),
        },
      });
    }
    return out;
  }, [graph, layout, view, selection, depth]);

  const routes = useMemo(() => routeEdges(graph, view.edges.filter((e) => e.emphasis !== 'hidden'), layout.boxes), [graph, view.edges, layout.boxes]);

  const edges = useMemo<ArchRfEdge[]>(() => {
    const out: ArchRfEdge[] = [];
    for (const ev of view.edges) {
      if (ev.emphasis === 'hidden') continue;
      const route = routes.get(ev.edge.id);
      if (!route) continue;
      const color = FLOW_META[ev.edge.flow].color;
      const label = ev.edge.label;
      const fits = !!label && ((!!ev.edge.alwaysLabel && !!route.points) || label.length * 6 + 48 <= route.length);
      const showLabel = ev.showLabel && fits && (ev.edge.flow !== 'governance' || !!selection);
      out.push({
        id: ev.edge.id,
        type: 'flow',
        source: ev.source,
        target: ev.target,
        sourceHandle: route.sourceHandle,
        targetHandle: route.targetHandle,
        zIndex: ev.emphasis === 'active' ? 20 : 0,
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 16, height: 16 },
        ariaLabel: `${FLOW_META[ev.edge.flow].label}: ${label ?? ''} ${ev.edge.explanation}`,
        data: { flow: ev.edge.flow, color, label, showLabel, emphasis: ev.emphasis, points: route.points, labelAt: route.labelAt, selected: selection?.type === 'edge' && selection.id === ev.edge.id },
      });
    }
    return out;
  }, [view, routes, selection]);

  const target = useMemo(() => {
    const boxes = scenario === 'overview' ? [] : view.focusIds.map((id) => layout.boxes.get(id)).filter((b): b is NonNullable<typeof b> => !!b);
    return unionBox(boxes) ?? layout.bounds;
  }, [scenario, view.focusIds, layout]);

  const fit = useCallback(
    (duration: number) => {
      const el = wrapRef.current;
      if (!el || !el.clientWidth || !el.clientHeight) return;
      const vp = getViewportForBounds({ x: target.x, y: target.y, width: target.w, height: target.h }, el.clientWidth, el.clientHeight, 0.25, 1.1, 28);
      void rf.setViewport(vp, { duration });
    },
    [rf, target],
  );

  const fitKey = `${scenario}|${Math.round(target.x)},${Math.round(target.y)},${Math.round(target.w)},${Math.round(target.h)}|${size.w}x${size.h}`;
  useEffect(() => {
    if (!size.w || !size.h || outline) return;
    const id = requestAnimationFrame(() => fit(prefersReducedMotion() ? 0 : 350));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, outline]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') select(null);
      const el = e.target as HTMLElement;
      if ((e.key === 'Enter' || e.key === ' ') && el.classList?.contains('react-flow__node')) {
        e.preventDefault();
        const id = el.getAttribute('data-id');
        if (id) select({ type: 'node', id });
      }
    },
    [select],
  );

  const availability = scenarioAvailability(scenario, design);
  const enable = ENABLE[scenario];

  return (
    <div className="canvas-wrap" ref={wrapRef} onKeyDown={onKeyDown} data-testid="canvas" data-scenario={scenario} data-node-count={nodes.length}>
      {outline ? (
        <Outline />
      ) : (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          connectionMode={ConnectionMode.Loose}
          nodesDraggable={false}
          nodesConnectable={false}
          edgesReconnectable={false}
          elementsSelectable
          minZoom={0.25}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, n) => select({ type: 'node', id: n.id })}
          onEdgeClick={(_, e) => select({ type: 'edge', id: e.id })}
          onPaneClick={() => select(null)}
          aria-label="Architecture canvas"
        />
      )}

      <div className="canvas-tools" role="toolbar" aria-label="Canvas tools">
        {design.solution && <select aria-label="Architecture site view" value={siteFocus} onChange={(e) => setSiteFocus(e.target.value)}><option value="">All sites</option>{design.solution.sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
        <button type="button" onClick={() => rf.zoomIn({ duration: 150 })} aria-label="Zoom in" disabled={outline}>＋</button>
        <button type="button" onClick={() => rf.zoomOut({ duration: 150 })} aria-label="Zoom out" disabled={outline}>－</button>
        <button type="button" onClick={() => fit(250)} aria-label="Fit to view" data-testid="fit" disabled={outline}>⤢</button>
        <button type="button" className={outline ? 'on' : ''} aria-pressed={outline} onClick={() => setOutline(!outline)} data-testid="outline-toggle">{outline ? 'Canvas' : 'Outline'}</button>
      </div>

      {!availability.ok && (
        <div className="canvas-banner" role="status" data-testid="scenario-empty">
          <span>{availability.message}</span>
          <span className="banner-actions">
            {enable && !design.solution && <button type="button" className="btn primary sm" onClick={() => patch(enable.patch)} data-testid="scenario-enable">{enable.label}</button>}
            {availability.section && <button type="button" className="btn sm" onClick={() => openSection(availability.section as never)}>Open settings</button>}
          </span>
        </div>
      )}

      {!outline && graph.flows.length > 0 && (
        <div className="legend" data-testid="legend">
          <button type="button" className="legend-title" aria-expanded={legendOpen} onClick={() => setLegendOpen(!legendOpen)}>Flows {legendOpen ? '▾' : '▸'}</button>
          {legendOpen && (
            <ul>
              {graph.flows.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    className={selection?.type === 'flow' && selection.id === f.id ? 'on' : ''}
                    title={f.description}
                    data-testid={`flow-${f.id}`}
                    onClick={() => select(selection?.type === 'flow' && selection.id === f.id ? null : { type: 'flow', id: f.id })}
                  >
                    <span className="swatch" style={{ background: f.color }} />
                    {f.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ArchitectureCanvas() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
