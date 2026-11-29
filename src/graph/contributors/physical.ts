import { gpuSupport } from '../../domain/catalog/gpus';
import { oemLabel, type Ctx } from '../builder';

const SECURITY_GPU = 'Confidential GPUs';

/** Physical infrastructure. Each topology emits a structurally different set of groups, nodes and edges. */
export function physical(ctx: Ctx) {
  const { d, c, b, anchors } = ctx;
  b.group('g.physical', {
    kind: 'physical',
    layer: 'physical',
    parentId: 'site.primary',
    collapsible: true,
    label: 'Physical infrastructure',
    sublabel: `${c.nodes} node(s) · ${c.racks} rack(s) · ${oemLabel(d)}`,
    layout: { dir: 'row', gap: 10, pad: 10 },
    meta: { topology: d.topology },
  });

  const base = { layer: 'physical' as const, meta: { oem: d.oem } };
  const tile = (id: string, parentId: string, label: string, sublabel: string, count: number) =>
    b.stack(id, { ...base, kind: 'compute-nodes', parentId, label, sublabel, count, tile: 'workload', support: 'Requires validation', supportNote: 'OEM qualification is verified separately against the Azure Local catalog.' });
  const tor = (id: string, parentId: string, label = 'Top-of-rack switches') =>
    b.chip(id, { ...base, kind: 'switch', parentId, label, sublabel: `${d.rackNic} Gbps storage NIC (planning)`, glyph: 'switch' });

  const addSan = (compute: string, supplemental = false) => {
    b.group('phys.sanrack', { ...base, kind: 'cluster', parentId: 'g.physical', label: 'External storage', sublabel: 'Subject to support validation', layout: { dir: 'column', gap: 8, pad: 10 }, grow: 1 });
    b.chip('san.fabric', { ...base, kind: 'switch', parentId: 'phys.sanrack', label: 'Storage fabric', sublabel: 'Block storage connectivity', glyph: 'switch', support: 'Requires validation' });
    b.chip('san.array', {
      ...base, kind: 'san', parentId: 'phys.sanrack', label: 'External SAN array',
      sublabel: supplemental ? 'Supplemental attachment · sized separately' : `${c.rawNeeded.toFixed(1)} TB capacity requirement`,
      icon: 'san-array.svg', support: 'Requires validation',
      supportNote: 'Validate external storage eligibility, the exact array and storage fabric with engineering and the OEM.',
    });
    b.link(compute, 'san.fabric', 'storage', 'Block storage access', 'Nodes reach external storage through the storage fabric.');
    b.link('san.fabric', 'san.array', 'storage', undefined, 'The storage fabric connects to the SAN array.');
    anchors.storage.push('san.array');
  };

  switch (d.topology) {
    case 'Hyperconverged': {
      b.group('phys.cluster', {
        ...base, kind: 'cluster', parentId: 'g.physical', label: `Hyperconverged cluster${c.clusters > 1 ? ` ×${c.clusters}` : ''}`,
        sublabel: d.externalStorage ? 'Integrated compute + storage · external SAN attached' : 'Integrated compute + storage', layout: { dir: 'row', gap: 10, pad: 10 },
      });
      tile('phys.nodes', 'phys.cluster', 'Compute + storage nodes', `${d.cores} cores · ${d.nodeRam} GB · ${d.nodeRaw} TB raw`, c.nodes);
      b.chip('phys.s2d', {
        ...base, kind: 'storage-pool', parentId: 'phys.cluster', label: 'Storage Spaces Direct pool',
        sublabel: `${c.rawNeeded.toFixed(1)} TB raw required · ${c.effectiveEfficiency}% efficiency`, icon: 'storage.svg',
      });
      tor('phys.tor', 'phys.cluster');
      b.link('phys.nodes', 'phys.s2d', 'storage', 'Pooled local disks', 'Each node contributes local disks to the shared storage pool.');
      b.link('phys.nodes', 'phys.tor', 'storage', 'Network', 'Nodes connect to the top-of-rack switches for storage and management traffic.');
      anchors.compute.push('phys.nodes');
      anchors.storage.push('phys.s2d');
      if (d.externalStorage) addSan('phys.nodes', true);
      break;
    }
    case 'Rack-aware cluster': {
      const physicalGroup = b.nodes.find((n) => n.id === 'g.physical')!;
      physicalGroup.layout = { dir: 'row', gap: 96, pad: 10 };
      const a = Math.ceil(c.nodes / 2);
      for (const [rack, zone, count] of [['A', 1, a], ['B', 2, c.nodes - a]] as const) {
        b.group(`phys.rack${rack}`, {
          ...base, kind: 'rack', parentId: 'g.physical', label: `Rack ${rack} · Zone ${zone}`, sublabel: 'Separate failure domain',
          layout: { dir: 'column', gap: 8, pad: 10 }, grow: 1,
        });
        tile(`rack${rack}.nodes`, `phys.rack${rack}`, 'Compute + storage nodes', `${d.cores} cores · ${d.nodeRam} GB`, count);
        tor(`rack${rack}.tor`, `phys.rack${rack}`);
        b.link(`rack${rack}.nodes`, `rack${rack}.tor`, 'storage', 'Network', 'Nodes connect to the rack top-of-rack switches.');
        anchors.compute.push(`rack${rack}.nodes`);
        anchors.storage.push(`rack${rack}.nodes`);
      }
      b.link('rackA.nodes', 'rackB.nodes', 'storage', `RTT ${d.rackLatency} ms`, `Inter-rack storage link: storage replicates between racks. Inter-rack round-trip time must be 1 ms or less; configured storage NIC ${d.rackNic} Gbps.`, true);
      break;
    }
    case 'Disaggregated': {
      b.group('phys.compute', { ...base, kind: 'cluster', parentId: 'g.physical', label: 'Compute cluster', sublabel: 'Compute only', layout: { dir: 'column', gap: 8, pad: 10 }, grow: 1 });
      tile('cmp.nodes', 'phys.compute', 'Compute nodes', `${d.cores} cores · ${d.nodeRam} GB`, c.nodes);
      tor('cmp.tor', 'phys.compute');
      b.link('cmp.nodes', 'cmp.tor', 'storage', 'Network', 'Compute nodes connect to the top-of-rack switches.');
      addSan('cmp.nodes');
      anchors.compute.push('cmp.nodes');
      break;
    }
    case 'Multi-rack': {
      b.group('phys.netrack', { ...base, kind: 'rack', parentId: 'g.physical', label: 'Network aggregation & SAN rack', sublabel: 'Managed fabric', layout: { dir: 'column', gap: 8, pad: 10 }, grow: 1 });
      b.chip('net.agg', { ...base, kind: 'switch', parentId: 'phys.netrack', label: 'Managed network aggregation', sublabel: 'Prescriptive rack-level fabric', glyph: 'switch', support: 'Requires validation' });
      b.chip('san.array', { ...base, kind: 'san', parentId: 'phys.netrack', label: 'SAN storage', sublabel: `${c.rawNeeded.toFixed(1)} TB capacity requirement`, icon: 'san-array.svg', support: 'Requires validation', supportNote: 'Prescriptive hardware; exact scale and eligibility must be validated.' });
      b.link('net.agg', 'san.array', 'storage', 'Storage access', 'The aggregation layer provides storage connectivity to the SAN.');
      const computeRacks = Math.max(3, c.racks - 1);
      const shown = Math.min(computeRacks, 5);
      let remaining = c.nodes;
      for (let i = 1; i <= shown; i++) {
        const here = i < shown ? Math.min(d.nodesPerRack, remaining) : remaining;
        remaining -= here;
        b.group(`phys.rack${i}`, { ...base, kind: 'rack', parentId: 'g.physical', label: `Compute rack ${i}`, sublabel: 'Rack-level failure domain', layout: { dir: 'column', gap: 8, pad: 10 }, grow: 1 });
        tile(`rack.${i}.nodes`, `phys.rack${i}`, 'Compute nodes', `${d.cores} cores · ${d.nodeRam} GB`, Math.max(0, here));
        b.link(`rack.${i}.nodes`, 'net.agg', 'storage', i === 1 ? 'Uplink' : undefined, 'Each compute rack uplinks to the managed network aggregation layer.');
        anchors.compute.push(`rack.${i}.nodes`);
      }
      if (computeRacks > shown) {
        b.chip('racks.more', { ...base, kind: 'rack', parentId: 'g.physical', label: `+${computeRacks - shown} more compute racks`, sublabel: 'Same pattern', glyph: 'rack' });
      }
      anchors.storage.push('san.array');
      break;
    }
  }

  if (d.ai.length) {
    const gpuKnown = c.gpuCount !== null;
    b.stack('phys.gpu', {
      ...base, kind: 'gpu', parentId: 'g.physical', label: `GPU hardware · ${d.gpu}`,
      sublabel: gpuKnown ? `GPU(s) · ${c.gpuNodes} GPU node(s) × ${d.gpuPerNode}${d.gpuManual > 0 ? ' · manual count' : ''}` : 'GPU quantity unverified',
      count: c.gpuCount, tile: 'gpu', focusIn: ['ai'],
      support: gpuSupport.has(d.gpu) ? 'Requires validation' : 'Unknown',
      supportNote: gpuSupport.has(d.gpu)
        ? 'Listed in the published Azure Local GPU assignment table; confirm exact hardware and engineering support.'
        : 'Not in the published Azure Local GPU assignment table used by this designer; support is unknown.',
      badges: d.services.includes(SECURITY_GPU) ? ['Confidential GPUs'] : undefined,
      meta: { gpu: d.gpu, gpuCount: c.gpuCount, gpuNodes: c.gpuNodes },
    });
    anchors.gpu = 'phys.gpu';
  }
}
