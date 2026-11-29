import { useArchitecture } from '../../state/useArchitecture';
import { useUi } from '../../state/uiStore';
import { SupportPill } from './nodes';
import type { ArchNode } from '../../graph/types';

/** Keyboard- and screen-reader-friendly alternative to the canvas: the same graph as a nested list. */
export function Outline() {
  const { graph, view, selection } = useArchitecture();
  const select = useUi((s) => s.select);
  const children = new Map<string | undefined, ArchNode[]>();
  for (const n of graph.nodes) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;

  const render = (n: ArchNode): React.ReactNode => {
    if (view.hidden.has(n.id)) return null;
    const kids = children.get(n.id) ?? [];
    if (n.render === 'frame') return kids.map(render);
    const out = graph.edges.filter((e) => e.source === n.id);
    return (
      <li key={n.id}>
        <button type="button" className={`outline-node${selection?.type === 'node' && selection.id === n.id ? ' on' : ''}`} onClick={() => select({ type: 'node', id: n.id })} data-testid={`outline-${n.id}`}>
          <strong>{n.label}</strong>
          {n.count != null && <span className="muted"> × {n.count}</span>}
          {n.sublabel && <span className="muted"> · {n.sublabel}</span>}
          {n.support && <SupportPill status={n.support} />}
        </button>
        {out.length > 0 && (
          <ul className="outline-edges" aria-label={`Connections from ${n.label}`}>
            {out.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => select({ type: 'edge', id: e.id })}>→ {label(e.target)}{e.label ? ` (${e.label})` : ''}</button>
              </li>
            ))}
          </ul>
        )}
        {kids.length > 0 && <ul>{kids.map(render)}</ul>}
      </li>
    );
  };
  const roots = children.get(undefined) ?? [];
  return (
    <nav className="outline" aria-label="Architecture outline">
      <ul>{roots.map(render)}</ul>
    </nav>
  );
}
