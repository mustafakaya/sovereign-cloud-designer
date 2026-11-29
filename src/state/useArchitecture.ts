import { useMemo } from 'react';
import { calculate } from '../domain/sizing';
import { findings } from '../domain/validation';
import { recommend } from '../domain/recommendations';
import { buildGraph } from '../graph/build';
import { layoutGraph } from '../graph/layout';
import { computeView } from '../graph/scenarios';
import { useDesign } from './designStore';
import { useUi } from './uiStore';

/**
 * Everything the canvas, KPIs, inspector and summary show is derived here from the one design model.
 * All steps are pure and synchronous, so a change in the design is reflected in the same render.
 */
export function useArchitecture() {
  const design = useDesign((s) => s.design);
  const scenario = useUi((s) => s.scenario);
  const layerOverrides = useUi((s) => s.layerOverrides);
  const rawSelection = useUi((s) => s.selection);

  const calc = useMemo(() => calculate(design), [design]);
  const issues = useMemo(() => findings(design, calc), [design, calc]);
  const recommendations = useMemo(() => recommend(design, calc), [design, calc]);
  const graph = useMemo(() => buildGraph(design, calc), [design, calc]);

  const selection = useMemo(() => {
    if (!rawSelection) return null;
    if (rawSelection.type === 'node') return graph.nodes.some((n) => n.id === rawSelection.id) ? rawSelection : null;
    if (rawSelection.type === 'edge') return graph.edges.some((e) => e.id === rawSelection.id) ? rawSelection : null;
    return graph.flows.some((f) => f.id === rawSelection.id) ? rawSelection : null;
  }, [rawSelection, graph]);

  const view = useMemo(() => computeView(graph, scenario, layerOverrides, selection), [graph, scenario, layerOverrides, selection]);
  const layout = useMemo(() => layoutGraph(graph, view), [graph, view]);

  return { design, calc, issues, recommendations, graph, view, layout, selection, scenario };
}
