import { connectivityById } from '../../domain/catalog/connectivity';
import type { Ctx } from '../builder';

/**
 * How the datacenter reaches Azure in connected mode through one of the five documented
 * outbound topologies. Chips are created Azure side first so the group reads Azure -> datacenter.
 */
export function connectivity({ d, b }: Ctx) {
  if (d.mode !== 'Connected') return;
  const option = connectivityById(d.connectivity);

  b.group('g.connectivity', {
    kind: 'connectivity-layer',
    layer: 'connectivity',
    parentId: 'frame.root',
    collapsible: true,
    label: 'Connectivity to Azure',
    sublabel: `${option.id}${option.privatePath ? ` · ${d.privateTransport}` : ''}`,
    layout: { dir: 'row', gap: 40, pad: 10 },
    focusIn: ['security'],
  });
  const base = { layer: 'connectivity' as const, parentId: 'g.connectivity', focusIn: ['security' as const] };

  b.chip('conn.transport', {
    ...base, kind: 'conn-transport', glyph: option.privatePath ? 'switch' : 'cloud',
    label: option.privatePath ? d.privateTransport : 'Public internet',
    sublabel: option.privatePath ? 'Private connection to an Azure virtual network' : 'Public Azure endpoints',
  });
  if (option.privatePath) {
    b.chip('conn.firewall', { ...base, kind: 'conn-proxy', glyph: 'lock', label: 'Azure Firewall explicit proxy', sublabel: 'Standard or Premium · /26 subnet', meta: { role: 'private-proxy' } });
  } else {
    b.chip('conn.perimeter', { ...base, kind: 'conn-firewall', glyph: 'boundary', label: 'Perimeter firewall', sublabel: option.allowList, meta: { role: 'perimeter' } });
    if (option.proxy) b.chip('conn.proxy', { ...base, kind: 'conn-proxy', glyph: 'switch', label: 'Enterprise proxy', sublabel: 'Central egress policy', meta: { role: 'proxy' } });
  }
  if (option.arcGateway) {
    b.chip('conn.arcgw', { ...base, kind: 'conn-gateway', icon: 'azure-arc.svg', label: 'Azure Arc gateway', sublabel: 'Tunnels HTTPS to allowed endpoints', meta: { role: 'arc-gateway' } });
  }

  // Outbound direction: datacenter side first, Azure region last.
  const outbound = ['conn.arcgw', 'conn.proxy', 'conn.firewall', 'conn.perimeter', 'conn.transport', 'conn.region'];
  const present = outbound.filter((id) => b.has(id));
  for (let i = 0; i < present.length - 1; i++) {
    b.link(present[i], present[i + 1], 'management', i === present.length - 2 ? 'Outbound' : undefined, 'Azure Local nodes reach Azure over this outbound path for registration, billing and lifecycle management.');
  }
  b.link('g.control', 'g.connectivity', 'management', undefined, 'Azure-hosted management services are reached over the configured outbound path.');
}
