import type { Design } from './design';
import { catalog, statusIn } from './catalog/services';
import { gpuSupport } from './catalog/gpus';
import { qualifyOEM } from './catalog/oem';
import { calculate, type Calc } from './sizing';

export type FindingScope = 'sovereignty' | 'connectivity' | 'services' | 'tenancy' | 'infrastructure' | 'oem' | 'ai' | 'security' | 'dr' | 'commercial';
export interface Finding {
  level: 'Blocker' | 'Review' | 'Info';
  text: string;
  scope: FindingScope;
}

export function findings(d: Design, c: Calc = calculate(d)): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding['level'], scope: FindingScope, text: string) => out.push({ level, scope, text });

  if (d.mode === 'Disconnected' && d.services.includes('Azure Monitor')) {
    add('Blocker', 'services', 'Azure Monitor is not available for disconnected operations; use a supported local monitoring approach.');
  }
  for (const name of d.services) {
    const row = catalog.find((x) => x.label === name);
    if (!row) continue;
    const status = statusIn(row, d.mode);
    const scope = row.category === 'Security & governance' ? 'security' : 'services';
    if (status === 'Not available') add('Blocker', scope, name + ' is not available in ' + d.mode.toLowerCase() + ' mode.');
    if (status === 'Preview / planned') add('Review', scope, name + ' is preview/planned in this mode; confirm current availability.');
    if (status === 'Requires validation') add('Review', scope, name + ' requires release-specific validation.');
    if (status === 'Unknown') add('Review', scope, name + ' availability is unknown for this mode.');
  }

  if (d.pricePath === 'OEM purchase') {
    add('Review', 'commercial', 'OEM purchase path requires negotiated OEM license price; Microsoft base-core meter is not automatically applied in this estimate.');
  }

  if (d.topology === 'Rack-aware cluster') {
    if (c.cpuNodes > 8 || c.storageNodes > 8 || c.memNodes > 8) {
      add('Blocker', 'infrastructure', 'Rack-aware sizing exceeds the 8-node supported configuration; split design or choose another topology.');
    }
    if (d.rackLatency > 1) add('Blocker', 'infrastructure', 'Rack-aware inter-rack RTT must be <=1 ms.');
    if (d.storageEfficiency !== c.effectiveEfficiency) {
      add('Info', 'infrastructure', 'Rack-aware storage efficiency is calculated from its chosen topology: 1+1 uses 50%; 2+2 and larger use 25%.');
    }
  }
  if (d.topology === 'Multi-rack') {
    add('Review', 'infrastructure', 'Multi-rack requires prescriptive hardware with one network/SAN rack and at least three compute racks. Exact scale and eligibility must be validated.');
  }
  if (d.topology === 'Disaggregated') {
    add('Review', 'infrastructure', 'Disaggregated designs require release-specific engineering and OEM validation of the external storage.');
  }
  if (d.tenancy !== 'Single tenant') {
    add('Review', 'tenancy', 'Multi-tenancy features and isolation models are roadmap-sensitive. Treat as a requirement until release eligibility is verified.');
  }

  if (d.ai.length) {
    if (!gpuSupport.has(d.gpu)) {
      add('Review', 'ai', `${d.gpu} is not in the published Azure Local GPU assignment table used by this designer. Obtain exact hardware and engineering confirmation.`);
    }
    if (c.gpuCount === null) {
      add('Review', 'ai', 'No exact published model/GPU benchmark is loaded; GPU count is undetermined.');
    } else {
      add('Info', 'ai', 'GPU count is derived from a published A10 throughput benchmark with configurable headroom and spare replicas; it is not a hardware support approval.');
    }
  }

  if (d.dr) {
    add('Review', 'dr', 'DR capacity is preliminary and needs workload RPO/RTO, replication, bandwidth and licensing validation.');
    if (d.replication === 'Synchronous') {
      add('Review', 'dr', 'Synchronous replication: confirm application, storage, latency and WAN support before using this design.');
    }
  }

  const oem = qualifyOEM(d.oem, d.sku, d.catalogId);
  if (oem.status === 'Incomplete') add('Review', 'oem', 'OEM exact SKU/catalog solution is not verified.');
  else if (oem.status === 'Unverified') add('Review', 'oem', 'Catalog ID is user-entered; confirm the exact bill of materials in the official Azure Local catalog.');

  if (d.mode === 'Disconnected') {
    add('Review', 'connectivity', 'Disconnected control plane capacity is modeled separately as at least 3 reference management nodes; verify exact requirements.');
  }

  if (d.airGap && d.mode === 'Connected') {
    add('Review', 'sovereignty', 'An air-gap requirement conflicts with Connected mode. Switch to Disconnected or document the approved exception.');
  }
  if (d.dataResidency && d.mode === 'Connected') {
    add('Info', 'sovereignty', 'Connected mode relies on Azure-hosted management services; confirm which metadata leaves the datacenter against your residency policy.');
  }
  if (d.keyControl && d.mode === 'Disconnected') {
    add('Review', 'sovereignty', 'Customer key control in Disconnected mode needs a local key-management approach; Azure Key Vault is not available here.');
  }
  return out;
}

export const countByLevel = (list: Finding[]) => ({
  Blocker: list.filter((x) => x.level === 'Blocker').length,
  Review: list.filter((x) => x.level === 'Review').length,
  Info: list.filter((x) => x.level === 'Info').length,
});
