import type { Design } from '../domain/design';
import type { Calc } from '../domain/sizing';
import type { ArchEdge, ArchNode, FlowId } from './types';

type NodeInit = Omit<ArchNode, 'render' | 'id'>;

export class GraphBuilder {
  nodes: ArchNode[] = [];
  edges: ArchEdge[] = [];
  private ids = new Set<string>();

  has(id: string) {
    return this.ids.has(id);
  }

  private push(render: ArchNode['render'], id: string, init: NodeInit) {
    if (this.ids.has(id)) throw new Error(`Duplicate graph node id: ${id}`);
    this.ids.add(id);
    this.nodes.push({ render, id, ...init });
  }

  group(id: string, init: NodeInit) {
    this.push('group', id, init);
  }
  frame(id: string, init: NodeInit) {
    this.push('frame', id, init);
  }
  chip(id: string, init: NodeInit) {
    this.push('chip', id, init);
  }
  stack(id: string, init: NodeInit) {
    this.push('stack', id, init);
  }
  tenants(id: string, init: NodeInit) {
    this.push('tenants', id, init);
  }

  /** Adds a directed edge. Edges whose endpoints do not exist are dropped by `prune()`, so contributors can link optionally. */
  link(source: string, target: string, flow: FlowId, label: string | undefined, explanation: string, alwaysLabel = false) {
    this.edges.push({ id: `${flow}:${source}>${target}`, source, target, flow, label, explanation, alwaysLabel });
  }

  prune() {
    const seen = new Set<string>();
    this.edges = this.edges.filter((e) => {
      if (!this.ids.has(e.source) || !this.ids.has(e.target) || seen.has(e.id)) return false;
      seen.add(e.id);
      return true;
    });
  }
}

export interface Ctx {
  d: Design;
  c: Calc;
  b: GraphBuilder;
  anchors: { platform: string; compute: string[]; storage: string[]; gpu: string | null; model: string | null };
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const oemLabel = (d: Design) => (d.oem === 'Not selected' ? 'Reference node' : `${d.oem} ${d.sku || '(SKU pending)'}`);
