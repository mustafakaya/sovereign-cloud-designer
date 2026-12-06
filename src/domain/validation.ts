import type { Design } from './design';
import { catalog, servicesForDesign, statusIn } from './catalog/services';
import { gpuSupport } from './catalog/gpus';
import { assessOEM } from './catalog/oem';
import { connectivityById, regionByName } from './catalog/connectivity';
import { calculate, type Calc } from './sizing';

export type FindingScope = 'sovereignty' | 'connectivity' | 'services' | 'tenancy' | 'infrastructure' | 'oem' | 'ai' | 'security' | 'dr' | 'commercial';
export interface Finding {
  level: 'Blocker' | 'Review' | 'Info';
  text: string;
  scope: FindingScope;
}

export function findings(d: Design, c: Calc = calculate(d)): Finding[] {
  if (d.solution && c.allocations) return [
    ...c.allocations.flatMap((a) => [
      ...findings(a.design, a.calc),
      ...(a.design.nodeRam <= 48 ? [{ level: 'Blocker' as const, scope: 'infrastructure' as const, text: 'Node RAM must exceed the 48 GB host reserve before workload memory capacity can be relied on.' }] : []),
      ...(a.calc.gpuCapacityUnknown ? [{ level: 'Review' as const, scope: 'ai' as const, text: 'GPU-equipped server capacity and billed cores are incomplete. Displayed server/core counts and hardware costs are known subtotals only; total host cost/TCO remain unknown.' }] : []),
    ].map((f) => ({ ...f, text: `[${a.siteId} / ${a.clusterId}] ${f.text}` }))),
    ...d.solution.recovery.map((r): Finding => ({ level: 'Review', scope: 'dr', text: `${r.sourceCluster} → ${r.targetCluster}: recovery capacity and RPO/RTO are unvalidated targets, not replication support evidence.` })),
    { level: 'Review', scope: 'infrastructure', text: 'Multi-site allocation is a planning model. Validate exact hardware, release, management boundaries and failover with engineering.' },
  ];
  const out: Finding[] = [];
  const add = (level: Finding['level'], scope: FindingScope, text: string) => out.push({ level, scope, text });

  if (d.mode === 'Disconnected' && d.services.includes('Azure Monitor')) {
    add('Blocker', 'services', 'Azure Monitor is not available for disconnected operations; use a supported local monitoring approach.');
  }
  for (const name of servicesForDesign(d)) {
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
    add('Review', 'commercial', 'OEM licence purchase costs require a negotiated quote and must be entered separately. External storage can add a monthly host service fee; confirm the applicable OEM agreement.');
  }
  if (c.hostPricing.rate === null) add('Review', 'commercial', 'Host service fee is unquoted. Contact your account representative; annual cost and TCO remain undetermined until a quoted rate is entered.');
  if (d.ahub && !c.hostPricing.ahbEligible) add('Review', 'commercial', 'Azure Hybrid Benefit is not applied: it is available only for eligible cloud-connected hyperconverged deployments without external storage (L1), not L2 or L3.');
  if (c.hostPricing.source === 'Manual quote') add('Info', 'commercial', 'The host fee uses a manually entered rate. Confirm that the quote covers the selected operating mode, architecture and all modeled physical cores.');
  if (d.topology === 'Hyperconverged' && d.externalStorage) add('Review', 'infrastructure', 'External SAN attachment requires hardware and release eligibility validation. SAN capacity, cost and workload allocation are not separately sized; local workload storage sizing is unchanged.');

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
    } else if (d.gpuManual > 0) {
      add('Review', 'ai', `GPU count of ${d.gpuManual} is a manual entry${c.estimate === null ? ' without a published benchmark' : ` (benchmark estimate: ${c.estimate})`}; validate it with a load test.`);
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

  const oem = assessOEM(d, { gpuModels: c.aiPlans?.map((a) => a.gpu) });
  if (oem.qualification.status === 'Incomplete') add('Review', 'oem', 'OEM exact SKU/catalog solution is not verified.');
  else if (oem.qualification.status !== 'Catalog matched') add('Review', 'oem', oem.qualification.message);
  else {
    add('Review', 'oem', 'Catalog entry matched; exact hardware, firmware, network, storage and release eligibility still require OEM confirmation.');
    for (const check of oem.checks.filter((check) => check.status === 'Not listed' || check.status === 'Unknown'))
      add('Review', 'oem', `${check.name}: ${check.status}. ${check.message}`);
  }
  if (oem.stale) add('Review', 'oem', `Catalog snapshot checked ${oem.checkedAt} is stale or has an invalid future timestamp. Recheck the official catalog.`);

  if (d.mode === 'Disconnected') {
    add('Review', 'connectivity', 'Disconnected control plane capacity is modeled separately as at least 3 reference management nodes; verify exact requirements.');
  }

  if (d.mode === 'Connected') connectedFindings(d, add);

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

type Add = (level: Finding['level'], scope: FindingScope, text: string) => void;

/** Region and outbound-connectivity rules from the Azure Local documentation. Connected mode only. */
function connectedFindings(d: Design, add: Add) {
  const region = regionByName(d.region);
  const option = connectivityById(d.connectivity);

  if (!region) {
    add('Review', 'connectivity', 'Azure region not selected. Choose the Azure region where the Azure Local control-plane resources will be created.');
  } else {
    if (region.preview) add('Review', 'connectivity', `${region.name} is a preview region for Azure Local.`);
    if (d.topology === 'Multi-rack' && !region.multiRack) {
      add('Blocker', 'connectivity', `${region.name} is not a listed multi-rack control-plane region. Documented regions: East US, Australia East and South Central US.`);
    }
    if (d.topology === 'Disaggregated' && !region.disaggregated) {
      add('Review', 'connectivity', `${region.name} is not listed for disaggregated deployments; confirm with engineering.`);
    }
    if (region.cloud === 'Azure Government' && d.services.includes('Foundry Local')) {
      add('Review', 'connectivity', 'The documented Foundry Local on Azure Local region list contains no Azure Government regions; confirm availability.');
    }
  }

  switch (d.connectivity) {
    case 'Direct outbound':
      add('Review', 'connectivity', 'Direct outbound needs more than 100 FQDNs on the perimeter firewall and is documented as best for labs or small isolated environments.');
      break;
    case 'Enterprise proxy':
      add('Info', 'connectivity', 'Enterprise proxy alone still needs more than 100 FQDNs allowed, and SSL inspection must be disabled for Azure Local endpoints. Adding Arc gateway reduces the allow list.');
      break;
    case 'Arc gateway':
      add('Info', 'connectivity', 'Arc gateway leaves fewer than 30 endpoints on the allow list (about 23 FQDNs remain). SSL inspection is not supported for Arc gateway endpoints.');
      break;
    case 'Private path':
      add('Review', 'connectivity', `Private path over ${d.privateTransport} requires Azure Local 2608 or later for new deployments, Azure Firewall Standard or Premium with explicit proxy, an AzureFirewallSubnet of /26 or larger, and an Arc gateway resource. Microsoft does not validate variations of this architecture.`);
      break;
  }
  if (option.privatePath && d.services.includes('Azure Key Vault')) {
    add('Review', 'connectivity', 'Azure Local requires public network access on the Azure Key Vault it uses; this can conflict with a private-only connectivity policy.');
  }
  if (d.topology === 'Multi-rack' && !option.privatePath) {
    add('Info', 'connectivity', 'The documented multi-rack architecture uses Azure ExpressRoute to connect on-premises infrastructure to Azure.');
  }
  if ((d.dataResidency || d.operatorSovereignty) && !option.privatePath) {
    add('Info', 'sovereignty', 'A sovereignty requirement is set while Azure Local connects over a public path. Private path keeps outbound traffic off the public internet.');
  }
}

export const countByLevel = (list: Finding[]) => ({
  Blocker: list.filter((x) => x.level === 'Blocker').length,
  Review: list.filter((x) => x.level === 'Review').length,
  Info: list.filter((x) => x.level === 'Info').length,
});
