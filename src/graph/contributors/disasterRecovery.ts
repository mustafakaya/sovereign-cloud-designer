import type { Ctx } from '../builder';

export function disasterRecovery({ d, c, b }: Ctx) {
  if (!d.dr) return;
  b.group('site.secondary', {
    kind: 'site',
    layer: 'secondary',
    collapsible: true,
    parentId: 'frame.sites',
    label: 'Secondary datacenter',
    sublabel: d.drStrategy,
    grow: 0,
    layout: { dir: 'column', gap: 10, pad: 12 },
    badges: ['Sovereign boundary'],
  });
  const base = { layer: 'secondary' as const, parentId: 'site.secondary' };
  b.chip('dr.platform', { ...base, kind: 'dr-platform', label: 'Azure Local (recovery)', icon: 'azure-local.svg', sublabel: `${d.topology} pattern`, support: 'Requires validation', supportNote: 'Recovery capacity and replication need validation against RPO/RTO, WAN and licensing.' });
  b.stack('dr.nodes', {
    ...base, kind: 'dr-nodes', label: 'Recovery nodes', sublabel: `${d.cores} cores · ${d.nodeRam} GB`, count: c.drNodes, tile: 'dr',
  });
  const pct = c.nodes > 0 ? Math.round((c.drNodes / c.nodes) * 100) : 0;
  b.chip('dr.capacity', { ...base, kind: 'dr-capacity', label: 'Recovery capacity', glyph: 'chart', sublabel: `${d.drStrategy} · ${pct}% of primary` });
  b.link('dr.platform', 'dr.nodes', 'storage', 'Hosts', 'The recovery Azure Local platform runs on the recovery nodes.');
  b.link(
    'site.primary', 'site.secondary', 'replication', `${d.replication} · RPO ${d.rpo} min`,
    `${d.replication} replication from the primary to the secondary datacenter. RPO ${d.rpo} min, RTO ${d.rto} min, ${d.bandwidth} Gbps inter-site bandwidth.`, true,
  );
}
