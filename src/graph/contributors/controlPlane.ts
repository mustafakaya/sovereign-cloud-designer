import { CONNECTED_BASELINE, serviceByLabel, statusIn } from '../../domain/catalog/services';
import { regionByName } from '../../domain/catalog/connectivity';
import type { Status } from '../../domain/catalog/services';
import { slug, type Ctx } from '../builder';

export const svcId = (label: string) => 'svc.' + slug(label);

/** Azure region (connected) or local management plane (disconnected). */
export function controlPlane({ d, c, b }: Ctx) {
  const connected = d.mode === 'Connected';
  const mode = d.mode;
  const region = connected ? regionByName(d.region) : undefined;

  b.group('g.control', {
    kind: 'control-plane',
    layer: 'control',
    parentId: connected ? 'frame.root' : 'site.primary',
    collapsible: true,
    label: connected ? `Azure region · ${region?.name ?? 'Not selected'} · management plane` : 'Local management plane · disconnected operations',
    sublabel: connected ? 'Azure-hosted · outside the customer datacenter' : 'Inside the customer boundary · no Azure-hosted dependency',
    layout: connected ? { dir: 'grid', cols: 9, gap: 10, pad: 10 } : { dir: 'column', gap: 10, pad: 10 },
    focusIn: ['security'],
    meta: connected ? { mode, region: d.region } : { mode },
  });

  if (connected) {
    let regionSupport: Status = 'Unknown';
    if (region) {
      regionSupport = region.preview ? 'Preview / planned' : 'Available';
      if (d.topology === 'Multi-rack' && !region.multiRack) regionSupport = 'Not available';
      else if (d.topology === 'Disaggregated' && !region.disaggregated) regionSupport = 'Requires validation';
    }
    b.chip('conn.region', {
      kind: 'conn-region', layer: 'control', parentId: 'g.control', glyph: 'cloud',
      label: region ? region.name : 'Azure region not selected',
      sublabel: region ? `${region.cloud} · control-plane resources` : 'Choose a supported region',
      support: regionSupport,
      supportNote: region ? 'Listed in the Azure Local system requirements; topology-specific availability is shown separately.' : 'No region selected, so regional support is unknown.',
      focusIn: ['security'],
      meta: { region: d.region },
    });
    const labels = [...CONNECTED_BASELINE, ...d.services.filter((s) => serviceByLabel(s)?.placement === 'azure' && !CONNECTED_BASELINE.includes(s))];
    for (const label of labels) {
      const svc = serviceByLabel(label)!;
      const id = svcId(label);
      const security = svc.category === 'Security & governance';
      b.chip(id, {
        kind: 'azure-service',
        layer: 'control',
        parentId: 'g.control',
        label,
        sublabel: svc.category,
        icon: svc.icon,
        support: statusIn(svc, mode),
        supportNote: svc.note,
        focusIn: security ? ['security'] : undefined,
        meta: { service: label },
      });
    }
    b.link('g.connectivity', 'plat.instance', 'management', 'Azure Arc · management', 'Azure Arc connects the Azure Local instance to Azure-hosted management, governance and lifecycle services over the configured connectivity path.', true);
    b.link(svcId('Microsoft Entra ID'), 'plat.instance', 'governance', 'Identity', 'Microsoft Entra ID provides cloud identity for management and access.');
    b.link(svcId('Azure Policy'), 'plat.instance', 'governance', 'Policy', 'Azure Policy evaluates and enforces governance on the Azure Local instance.');
    b.link(svcId('Defender for Cloud'), 'plat.instance', 'governance', 'Security posture', 'Defender for Cloud assesses security posture and threats.');
    b.link(svcId('Azure Update Manager'), 'plat.instance', 'governance', 'Updates', 'Azure Update Manager orchestrates updates.');
    b.link('plat.instance', svcId('Azure Monitor'), 'governance', 'Telemetry', 'Telemetry and logs flow to Azure Monitor.');
    b.link(svcId('Azure Key Vault'), 'plat.instance', 'governance', 'Keys & secrets', 'Azure Key Vault holds keys and secrets for workloads.');
  } else {
    b.group('ctrl.dependencies', {
      kind: 'local-management-services',
      layer: 'control',
      parentId: 'g.control',
      label: 'Local management services',
      layout: { dir: 'grid', cols: 6, gap: 10, pad: 10 },
    });
    const local: [string, string, string, string, 'Available' | undefined][] = [
      ['ctrl.identity', 'Local identity', 'AD DS / AD FS (customer-provided)', 'ad-fs.svg', 'Available'],
      ['ctrl.dns', 'DNS', 'Customer-provided', 'dns.svg', undefined],
      ['ctrl.pki', 'PKI', 'Customer-provided certificates', 'pki.svg', undefined],
      ['ctrl.policy', 'Local policy', 'Policy implementation for disconnected', 'policy.svg', 'Available'],
      ['ctrl.monitor', 'Local monitoring', 'SCOM', 'monitor.svg', 'Available'],
      ['ctrl.updates', 'Offline update repository', 'Local lifecycle management', 'updates.svg', 'Available'],
    ];
    for (const [id, label, sublabel, icon, support] of local) {
      b.chip(id, {
        kind: 'local-service',
        layer: 'control',
        parentId: 'ctrl.dependencies',
        label,
        sublabel,
        icon,
        support,
        focusIn: ['ctrl.identity', 'ctrl.pki', 'ctrl.dns', 'ctrl.policy'].includes(id) ? ['security'] : undefined,
        meta: { service: label },
      });
    }
    b.group('ctrl.hosting', {
      kind: 'management-hosting',
      layer: 'control',
      parentId: 'g.control',
      label: 'Control plane hosting',
      sublabel: 'Dedicated management cluster · separate from workload nodes',
      layout: { dir: 'row', gap: 96, pad: 10 },
    });
    b.chip('ctrl.local', {
      kind: 'local-control-plane',
      layer: 'control',
      parentId: 'ctrl.hosting',
      label: 'Local control plane',
      sublabel: 'Runs on dedicated management nodes',
      icon: 'azure-local.svg',
    });
    b.stack('ctrl.mgmt', {
      kind: 'mgmt-nodes',
      layer: 'control',
      parentId: 'ctrl.hosting',
      label: 'Management plane nodes',
      sublabel: 'Reference minimum: 3 nodes',
      count: c.mgmt,
      tile: 'mgmt',
      support: 'Requires validation',
      supportNote: 'Disconnected control plane capacity is a reference assumption; verify exact requirements.',
    });
    // Other selected Azure services stay visible so conflicts remain explicit.
    for (const label of d.services) {
      if (label === 'Defender for Cloud') continue;
      const svc = serviceByLabel(label);
      if (!svc || svc.placement !== 'azure' || svc.label === 'Azure Policy' || svc.label === 'Azure Arc') continue;
      const status = statusIn(svc, mode);
      b.chip(svcId(label), {
        kind: 'azure-service',
        layer: 'control',
        parentId: 'ctrl.dependencies',
        label,
        sublabel: svc.note ?? 'Azure-hosted service',
        icon: svc.icon,
        support: status,
        supportNote: svc.note,
        meta: { service: label },
      });
    }
    b.link('ctrl.local', 'ctrl.mgmt', 'management', 'Runs on', 'The local control plane runs on the dedicated management cluster inside the sovereign datacenter. Its capacity is modeled separately from workload nodes.', true);
    b.link('ctrl.local', 'plat.instance', 'management', 'Local control plane', 'The local management plane drives lifecycle and control of the Azure Local instance without an Azure dependency.', true);
    b.link('ctrl.identity', 'plat.instance', 'governance', 'Local identity', 'Local identity (AD DS / AD FS) authenticates management and access.');
    b.link('ctrl.policy', 'plat.instance', 'governance', 'Policy', 'Local policy implementation governs the instance.');
    b.link('ctrl.updates', 'plat.instance', 'governance', 'Offline updates', 'Offline update repository delivers updates.');
    b.link('plat.instance', 'ctrl.monitor', 'governance', 'Telemetry', 'Telemetry flows to local monitoring.');
    b.link('ctrl.pki', 'ctrl.identity', 'governance', 'Certificates', 'PKI issues certificates used by local identity services.');
  }
  const gridId = connected ? 'g.control' : 'ctrl.dependencies';
  const grid = b.nodes.find((n) => n.id === gridId)!;
  const count = b.nodes.filter((n) => n.parentId === gridId).length;
  grid.layout = { dir: 'grid', cols: Math.min(connected ? 9 : 6, Math.max(1, count)), gap: 10, pad: 10 };
}
