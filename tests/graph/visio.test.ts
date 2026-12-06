import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { initial } from '../../src/domain/design';
import { toSolution } from '../../src/domain/solution';
import { buildGraph } from '../../src/graph/build';
import { computeView } from '../../src/graph/scenarios';
import { layoutGraph } from '../../src/graph/layout';
import { visioPackage, type VisioDiagram } from '../../src/exports/visio';

const diagram = (multi = false): VisioDiagram => {
  const design = { ...initial, dr: true, ai: ['RAG' as const], project: 'Cloud & <private> "design"' };
  const graph = buildGraph(multi ? { ...design, solution: toSolution(design) } : design);
  const view = computeView(graph, 'overview', {}, null);
  return { graph, view, layout: layoutGraph(graph, view), project: design.project };
};
const packageXml = (d: VisioDiagram) => {
  const icons = new Map(d.graph.nodes.flatMap((n) => n.icon ? [[n.icon, new Uint8Array([137, 80, 78, 71])] as const] : []));
  const files = unzipSync(visioPackage(d, icons));
  const xml = (name: string) => {
    const doc = new DOMParser().parseFromString(strFromU8(files[name]), 'text/xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    return doc;
  };
  return { files, xml, page: xml('visio/pages/page1.xml') };
};

describe('editable Visio architecture export', () => {
  for (const multi of [false, true]) it(`preserves ${multi ? 'multi-site' : 'single-site'} shapes, grouping, connections and icon relationships`, () => {
    const d = diagram(multi);
    const { files, xml, page } = packageXml(d);
    for (const name of Object.keys(files).filter((n) => n.endsWith('.xml') || n.endsWith('.rels'))) xml(name);
    const documentRels = xml('visio/_rels/document.xml.rels');
    for (const rel of documentRels.querySelectorAll('Relationship')) expect(files[`visio/${rel.getAttribute('Target')}`]).toBeDefined();
    expect(documentRels.querySelector('Relationship[Target="windows.xml"]')).not.toBeNull();
    const shapes = [...page.querySelectorAll('Shape')];
    const ids = shapes.map((s) => s.getAttribute('ID'));
    expect(new Set(ids).size).toBe(ids.length);
    const named = new Map(shapes.map((s) => [s.getAttribute('NameU'), s]));
    const visible = d.graph.nodes.filter((n) => d.layout.boxes.has(n.id) && n.render !== 'frame');
    for (const node of visible) {
      const shape = named.get(node.id)!;
      expect(shape, node.id).toBeDefined();
      expect(shape.querySelector(':scope > Text')?.textContent).toContain(node.label);
      if (node.parentId && named.has(node.parentId)) expect(shape.parentElement?.parentElement).toBe(named.get(node.parentId));
      if (node.icon) expect(shape.querySelector('ForeignData Rel')).not.toBeNull();
      if (shape.getAttribute('Type') === 'Group') expect(shape.querySelector(':scope > Cell[N="DisplayMode"]')?.getAttribute('V')).toBe('1');
      expect(shape.querySelectorAll(':scope > Section[N="Connection"] Row[T="Connection"]')).toHaveLength(4);
    }
    const edges = d.view.edges.filter((e) => e.emphasis !== 'hidden');
    expect(page.querySelectorAll('Connect')).toHaveLength(edges.length * 2);
    for (const edge of edges) {
      const shape = named.get(edge.edge.id)!;
      expect(shape.querySelector(':scope > Data2')?.textContent).toBe(edge.edge.explanation);
      const connects = [...page.querySelectorAll('Connect')].filter((c) => c.getAttribute('FromSheet') === shape.getAttribute('ID'));
      expect(connects.map((c) => c.getAttribute('ToSheet'))).toEqual([named.get(edge.source)!.getAttribute('ID'), named.get(edge.target)!.getAttribute('ID')]);
      expect(shape.querySelector('Cell[N="BeginX"]')?.getAttribute('F')).toContain('PAR(PNT(');
    }
    const rels = xml('visio/pages/_rels/page1.xml.rels');
    for (const rel of rels.querySelectorAll('Relationship')) expect(files[rel.getAttribute('Target')!.replace('../', 'visio/')]).toBeDefined();
    expect(named.get('PlanningCaveat')?.textContent).toContain(d.project);
    expect(xml('visio/pages/pages.xml').querySelectorAll('Section[N="Layer"] Row').length).toBeGreaterThan(0);
  });

  it('omits collapsed descendants and glues redirected edges to the visible group', () => {
    const d = diagram();
    d.view = computeView(d.graph, 'security', { physical: 'collapsed' }, null);
    d.layout = layoutGraph(d.graph, d.view);
    const { page } = packageXml(d);
    const names = [...page.querySelectorAll('Shape')].map((s) => s.getAttribute('NameU'));
    for (const id of d.view.hidden) expect(names).not.toContain(id);
    for (const id of d.view.collapsed) expect(names).toContain(id);
    for (const connect of page.querySelectorAll('Connect')) expect(page.querySelector(`Shape[ID="${connect.getAttribute('ToSheet')}"]`)).not.toBeNull();
  });

  it('fails explicitly when required icons cannot be embedded', () => {
    expect(() => visioPackage(diagram(), new Map())).toThrow('Visio icon unavailable');
  });
});
