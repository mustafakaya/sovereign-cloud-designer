import { strToU8, zipSync } from 'fflate';
import type { ArchGraph, ArchNode } from '../graph/types';
import { FLOW_META } from '../graph/types';
import type { Box } from '../graph/layout';
import type { ViewState } from '../graph/scenarios';
import { routeEdges, type Handle, type Pt } from '../graph/routing';
import { iconUrl } from '../ui/icons';
import { escapeMarkup } from './solution';

const NS = 'http://schemas.microsoft.com/office/visio/2012/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const VISIO_REL = 'http://schemas.microsoft.com/visio/2010/relationships/';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const SCALE = 96;
const x = (value: unknown) => escapeMarkup(String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''));
const cell = (name: string, value: string | number, formula?: string) => `<Cell N="${name}" V="${x(value)}"${formula ? ` F="${x(formula)}"` : ''}/>`;
const section = (name: string, content: string) => `<Section N="${name}">${content}</Section>`;
const row = (index: number, content: string, type?: string) => `<Row IX="${index}"${type ? ` T="${type}"` : ''}>${content}</Row>`;
const relations = (items: { id: string; type: string; target: string }[]) => XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${x(r.target)}"/>`).join('')}</Relationships>`;

const transform = (box: Box) => [
  cell('PinX', box.x + box.w / 2), cell('PinY', box.y + box.h / 2),
  cell('Width', box.w), cell('Height', box.h),
  cell('LocPinX', box.w / 2, 'Width*0.5'), cell('LocPinY', box.h / 2, 'Height*0.5'), cell('Angle', 0),
].join('');
const rectangle = (w: number, h: number) => `<Section N="Geometry" IX="0">${cell('NoFill', 0)}${[
  [0, 0], [w, 0], [w, h], [0, h], [0, 0],
].map(([px, py], i) => row(i + 1, cell('X', px, `Width*${px ? 1 : 0}`) + cell('Y', py, `Height*${py ? 1 : 0}`), i ? 'LineTo' : 'MoveTo')).join('')}</Section>`;
const character = (size: number) => section('Character', row(0, cell('Font', 0) + cell('Size', size / 72) + cell('Color', '#163a5f')));
const paragraph = section('Paragraph', row(0, cell('HorzAlign', 0)));
const pointAt = (box: Box, side: Handle): Pt => ({
  x: box.x + (side === 'l' ? 0 : side === 'r' ? box.w : box.w / 2),
  y: box.y + (side === 't' ? 0 : side === 'b' ? box.h : box.h / 2),
});
const SIDES: Handle[] = ['t', 'r', 'b', 'l'];
const connectionPoints = (w: number, h: number) => section('Connection', SIDES.map((side, i) => {
  const px = side === 'l' ? 0 : side === 'r' ? 1 : 0.5;
  const py = side === 'b' ? 0 : side === 't' ? 1 : 0.5;
  return row(i, cell('X', w * px, `Width*${px}`) + cell('Y', h * py, `Height*${py}`) + cell('DirX', side === 'r' ? 1 : side === 'l' ? -1 : 0) + cell('DirY', side === 't' ? 1 : side === 'b' ? -1 : 0) + cell('Type', 0), 'Connection');
}).join(''));

export interface VisioDiagram {
  graph: ArchGraph;
  view: ViewState;
  layout: { boxes: Map<string, Box>; bounds: Box };
  project: string;
}

/** Icons are picture subshapes; architecture geometry and text remain native Visio objects. */
export function visioPackage({ graph, view, layout, project }: VisioDiagram, icons: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const nodes = graph.nodes.filter((n) => layout.boxes.has(n.id) && n.render !== 'frame');
  if (!nodes.length) throw new Error('There are no visible architecture components to export.');
  const edges = view.edges.filter((e) => e.emphasis !== 'hidden');
  const routes = routeEdges(graph, edges, layout.boxes);
  const points = [...layout.boxes.values()].flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]).concat([...routes.values()].flatMap((r) => r.points ?? []));
  const left = Math.min(...points.map((p) => p.x)) - 40;
  const top = Math.min(...points.map((p) => p.y)) - 40;
  const right = Math.max(...points.map((p) => p.x)) + 40;
  const bottom = Math.max(...points.map((p) => p.y)) + 80;
  const width = (right - left) / SCALE;
  const height = (bottom - top) / SCALE;
  const pagePoint = (p: Pt): Pt => ({ x: (p.x - left) / SCALE, y: (bottom - p.y) / SCALE });
  const pageBox = (b: Box): Box => ({ x: (b.x - left) / SCALE, y: (bottom - b.y - b.h) / SCALE, w: b.w / SCALE, h: b.h / SCALE });
  const ids = new Map(nodes.map((n, i) => [n.id, i + 1]));
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  let nextId = nodes.length + 1;
  const layers = [...new Set(nodes.map((n) => n.layer))];
  const layerIndex = new Map(layers.map((l, i) => [l, i]));
  const children = new Map<string | undefined, ArchNode[]>();
  for (const n of nodes) {
    let parent = n.parentId;
    while (parent && !ids.has(parent)) parent = byId.get(parent)?.parentId;
    children.set(parent, [...(children.get(parent) ?? []), n]);
  }
  const media = new Map<string, { id: string; target: string }>();
  const files: Record<string, Uint8Array> = {};
  for (const icon of new Set(nodes.flatMap((n) => n.icon ? [n.icon] : []))) {
    const bytes = icons.get(icon);
    if (!bytes?.length) throw new Error(`Visio icon unavailable: ${icon}`);
    const index = media.size + 1;
    media.set(icon, { id: `rId${index}`, target: `../media/image${index}.png` });
    files[`visio/media/image${index}.png`] = bytes;
  }
  const nodeShape = (node: ArchNode, parentBox?: Box): string => {
    const absolute = pageBox(layout.boxes.get(node.id)!);
    const box = { ...absolute, x: absolute.x - (parentBox?.x ?? 0), y: absolute.y - (parentBox?.y ?? 0) };
    const container = node.render === 'group';
    const kids = children.get(node.id) ?? [];
    const grouped = kids.length > 0 || !!node.icon;
    const body = [node.label];
    if (!container && view.detail.get(node.id) === 'expanded' && node.sublabel) body.push(node.sublabel);
    if (!container && node.count !== undefined) body.push(`Count: ${node.count ?? 'Unknown'}`);
    if (!container && node.support) body.push(node.support);
    if (!container && view.detail.get(node.id) === 'expanded' && node.badges?.length) body.push(node.badges.join(' / '));
    const textHeight = container ? Math.min(box.h, 28 / SCALE) : box.h;
    const inset = node.icon ? 32 / SCALE : 8 / SCALE;
    const styles = cell('FillForegnd', container ? '#f4f8fc' : '#ffffff') + cell('FillPattern', 1) +
      (grouped ? cell('DisplayMode', 1) + cell('SelectMode', 1) + cell('IsTextEditTarget', 1) : '') +
      cell('LineColor', node.support === 'Not available' ? '#c4314b' : '#9fb4ca') + cell('LineWeight', 1 / SCALE) +
      cell('Rounding', 8 / SCALE) + cell('VerticalAlign', 0) + cell('LayerMember', layerIndex.get(node.layer)!) +
      cell('TxtPinX', inset + (box.w - inset) / 2) + cell('TxtPinY', box.h - textHeight / 2) +
      cell('TxtWidth', box.w - inset) + cell('TxtHeight', textHeight) +
      cell('TxtLocPinX', (box.w - inset) / 2) + cell('TxtLocPinY', textHeight / 2) +
      cell('LeftMargin', 0) + cell('RightMargin', 4 / SCALE) + cell('TopMargin', 6 / SCALE) + cell('BottomMargin', 0);
    let contents = kids.map((n) => nodeShape(n, absolute)).join('');
    if (node.icon) {
      const image = media.get(node.icon)!;
      contents += `<Shape ID="${nextId++}" Type="Foreign" NameU="Icon">${transform({ x: 8 / SCALE, y: box.h - 27 / SCALE, w: 20 / SCALE, h: 20 / SCALE })}${cell('ImgOffsetX', 0)}${cell('ImgOffsetY', 0)}${cell('ImgWidth', 20 / SCALE)}${cell('ImgHeight', 20 / SCALE)}${cell('LinePattern', 0)}<ForeignData ForeignType="Bitmap" CompressionType="PNG"><Rel r:id="${image.id}"/></ForeignData></Shape>`;
    }
    return `<Shape ID="${ids.get(node.id)}" Type="${grouped ? 'Group' : 'Shape'}" NameU="${x(node.id)}">${transform(box)}${styles}${connectionPoints(box.w, box.h)}${character(8)}${paragraph}${rectangle(box.w, box.h)}${grouped ? `<Shapes>${contents}</Shapes>` : ''}<Text>${x(body.join('\n'))}</Text><Data1>${x(node.id)}</Data1><Data2>${x(node.supportNote ?? node.sublabel ?? '')}</Data2></Shape>`;
  };
  const shapes = (children.get(undefined) ?? []).map((n) => nodeShape(n));
  const connects: string[] = [];
  for (const ev of edges) {
    const route = routes.get(ev.edge.id);
    const sourceId = ids.get(ev.source);
    const targetId = ids.get(ev.target);
    if (!route || !sourceId || !targetId) throw new Error(`Visio connector endpoints unavailable: ${ev.edge.id}`);
    const source = layout.boxes.get(ev.source)!;
    const target = layout.boxes.get(ev.target)!;
    const pts = (route.points ?? [pointAt(source, route.sourceHandle), pointAt(target, route.targetHandle)]).map(pagePoint);
    const begin = pts[0], end = pts[pts.length - 1];
    const dx = end.x - begin.x, dy = end.y - begin.y;
    const length = Math.hypot(dx, dy);
    if (!length) throw new Error(`Visio connector has coincident endpoints: ${ev.edge.id}`);
    const id = nextId++;
    const glue = (prefix: string, shapeId: number, side: Handle, p: Pt) => {
      const index = SIDES.indexOf(side) + 1;
      const formula = `PAR(PNT(Sheet.${shapeId}!Connections.X${index},Sheet.${shapeId}!Connections.Y${index}))`;
      connects.push(`<Connect FromSheet="${id}" FromCell="${prefix}X" FromPart="${prefix === 'Begin' ? 9 : 12}" ToSheet="${shapeId}" ToCell="Connections.X${index}" ToPart="${100 + index - 1}"/>`);
      return cell(`${prefix}X`, p.x, formula) + cell(`${prefix}Y`, p.y, formula);
    };
    const geometry = pts.map((p, i) => {
      const lx = ((p.x - begin.x) * dx + (p.y - begin.y) * dy) / length;
      const ly = (-(p.x - begin.x) * dy + (p.y - begin.y) * dx) / length;
      return row(i + 1, cell('X', lx, `Width*${lx / length}`) + cell('Y', ly), i ? 'LineTo' : 'MoveTo');
    }).join('');
    const label = ev.showLabel ? ev.edge.label : '';
    const textWidth = Math.max(1, ((label?.length ?? 0) * 6 + 24) / SCALE);
    const textCells = cell('TxtPinX', length / 2, 'Width*0.5') + cell('TxtPinY', 0) + cell('TxtWidth', textWidth) +
      cell('TxtHeight', 24 / SCALE) + cell('TxtLocPinX', textWidth / 2) + cell('TxtLocPinY', 12 / SCALE);
    shapes.push(`<Shape ID="${id}" Type="Shape" NameU="${x(ev.edge.id)}">${cell('PinX', (begin.x + end.x) / 2, '(BeginX+EndX)/2')}${cell('PinY', (begin.y + end.y) / 2, '(BeginY+EndY)/2')}${cell('Width', length, 'SQRT((EndX-BeginX)^2+(EndY-BeginY)^2)')}${cell('Height', 0)}${cell('LocPinX', length / 2, 'Width*0.5')}${cell('LocPinY', 0)}${cell('Angle', Math.atan2(dy, dx), 'ATAN2(EndY-BeginY,EndX-BeginX)')}${glue('Begin', sourceId, route.sourceHandle, begin)}${glue('End', targetId, route.targetHandle, end)}${cell('ObjType', 2)}${cell('LineColor', FLOW_META[ev.edge.flow].color)}${cell('LineWeight', 1.5 / SCALE)}${cell('EndArrow', 4)}${cell('FillPattern', 0)}${cell('TxtAngle', -Math.atan2(dy, dx), '-Angle')}${textCells}${character(7)}<Section N="Geometry" IX="0">${cell('NoFill', 1)}${geometry}</Section>${label ? `<Text>${x(label)}</Text>` : ''}<Data1>${x(ev.edge.id)}</Data1><Data2>${x(ev.edge.explanation)}</Data2></Shape>`);
  }
  shapes.push(`<Shape ID="${nextId++}" Type="Shape" NameU="PlanningCaveat">${transform({ x: 40 / SCALE, y: 16 / SCALE, w: width - 80 / SCALE, h: 24 / SCALE })}${cell('LinePattern', 0)}${cell('FillPattern', 0)}${character(8)}${paragraph}<Text>${x(project)} - Planning candidate; product, hardware and failover validation required.</Text></Shape>`);
  const add = (name: string, content: string) => { files[name] = strToU8(content); };
  add('[Content_Types].xml', XML + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/visio/document.xml" ContentType="application/vnd.ms-visio.drawing.main+xml"/><Override PartName="/visio/pages/pages.xml" ContentType="application/vnd.ms-visio.pages+xml"/><Override PartName="/visio/pages/page1.xml" ContentType="application/vnd.ms-visio.page+xml"/><Override PartName="/visio/windows.xml" ContentType="application/vnd.ms-visio.windows+xml"/></Types>`);
  add('_rels/.rels', relations([{ id: 'rId1', type: VISIO_REL + 'document', target: 'visio/document.xml' }]));
  add('visio/document.xml', XML + `<VisioDocument xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><DocumentSettings TopPage="0"/><FaceNames><FaceName NameU="Segoe UI"/></FaceNames></VisioDocument>`);
  add('visio/_rels/document.xml.rels', relations([{ id: 'rId1', type: VISIO_REL + 'pages', target: 'pages/pages.xml' }, { id: 'rId2', type: VISIO_REL + 'windows', target: 'windows.xml' }]));
  add('visio/windows.xml', XML + `<Windows xmlns="${NS}"><Window ID="0" WindowType="Drawing" ContainerType="Page" Page="0" ViewScale="-1" ViewCenterX="${width / 2}" ViewCenterY="${height / 2}"/></Windows>`);
  add('visio/pages/pages.xml', XML + `<Pages xmlns="${NS}" xmlns:r="${REL}"><Page ID="0" NameU="Architecture" Name="Architecture"><PageSheet>${cell('PageWidth', width)}${cell('PageHeight', height)}${cell('PageScale', 1)}${cell('DrawingScale', 1)}${section('Layer', layers.map((l, i) => row(i, cell('Name', l) + cell('Visible', 1) + cell('Print', 1) + cell('Active', 0) + cell('Lock', 0))).join(''))}</PageSheet><Rel r:id="rId1"/></Page></Pages>`);
  add('visio/pages/_rels/pages.xml.rels', relations([{ id: 'rId1', type: VISIO_REL + 'page', target: 'page1.xml' }]));
  add('visio/pages/page1.xml', XML + `<PageContents xmlns="${NS}" xmlns:r="${REL}" xml:space="preserve"><Shapes>${shapes.join('')}</Shapes><Connects>${connects.join('')}</Connects></PageContents>`);
  if (media.size) add('visio/pages/_rels/page1.xml.rels', relations([...media.values()].map((m) => ({ ...m, type: REL + '/image' }))));
  return zipSync(files);
}

async function pngIcon(icon: string): Promise<Uint8Array> {
  const response = await fetch(iconUrl(icon));
  if (!response.ok) throw new Error(`Visio icon unavailable: ${icon}`);
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Visio export requires canvas image support.');
    context.drawImage(image, 0, 0, 64, 64);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error(`Could not encode Visio icon: ${icon}`)), 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function diagramVisio(diagram: VisioDiagram): Promise<Uint8Array> {
  const icons = new Map<string, Uint8Array>();
  for (const icon of new Set(diagram.graph.nodes.filter((n) => diagram.layout.boxes.has(n.id) && n.render !== 'frame').flatMap((n) => n.icon ? [n.icon] : []))) {
    icons.set(icon, await pngIcon(icon));
  }
  return visioPackage(diagram, icons);
}
