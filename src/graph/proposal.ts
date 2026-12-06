import type { ArchitectureProposal } from '../ai/architecture';

export function proposalLayout(proposal: ArchitectureProposal) {
  const outgoing = new Map(proposal.components.map((c) => [c.id, [] as string[]]));
  const incoming = new Set(proposal.connections.map((c) => c.target));
  for (const edge of proposal.connections) outgoing.get(edge.source)!.push(edge.target);
  const levels = new Map<string, number>();
  const pending = proposal.components.filter((c) => !incoming.has(c.id)).map((c) => ({ id: c.id, level: 0 }));
  if (!pending.length) pending.push({ id: proposal.components[0].id, level: 0 });
  const visit = () => {
    while (pending.length) {
      const current = pending.shift()!;
      if (levels.has(current.id)) continue;
      levels.set(current.id, Math.min(5, current.level));
      for (const target of outgoing.get(current.id)!) pending.push({ id: target, level: current.level + 1 });
    }
  };
  visit();
  for (const component of proposal.components) {
    if (!levels.has(component.id)) { pending.push({ id: component.id, level: 0 }); visit(); }
  }
  const rows = new Map<number, number>();
  const nodes = proposal.components.map((component) => {
    const level = levels.get(component.id)!;
    const row = rows.get(level) ?? 0;
    rows.set(level, row + 1);
    return { component, x: 40 + level * 340, y: 80 + row * 180, width: 250, height: 110 };
  });
  return { nodes, width: Math.max(...nodes.map((n) => n.x + n.width)) + 40, height: Math.max(...nodes.map((n) => n.y + n.height)) + 80 };
}
