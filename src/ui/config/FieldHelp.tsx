import { useState } from 'react';
import { Popover, PopoverSurface, PopoverTrigger } from '@fluentui/react-components';
import type { Design } from '../../domain/design';

const explanations: Record<keyof Design, string> = {
  solution: 'Named sites, clusters, mixed workload groups and explicit recovery capacity allocations share the same design engine. Product support and failover require engineering validation.',
  requirementLinks: 'Approved requirement mappings and source references for architecture traceability. Changing a design does not make its originating requirement compliant.',
  project: 'A name for this design, used in the summary and exported file. It does not change sizing.',
  mode: 'Connected uses Azure-hosted management and an outbound connection. Disconnected uses a local control plane and separately sized management nodes inside your datacenter. Choose according to your connectivity and sovereignty requirements.',
  region: 'The Azure region where control-plane resources are created, not the physical location of your servers. Check the supported region list for your topology, cloud and services.',
  connectivity: 'Choose how your servers reach Azure management endpoints. A proxy centralizes outbound policy; Arc gateway reduces the firewall allow list. Private path uses a prescribed private connection architecture. Check the linked requirements before choosing.',
  privateTransport: 'The transport for a private path to Azure: ExpressRoute or site-to-site VPN. Choose based on your approved network architecture, bandwidth, availability and current Azure Local requirements.',
  topology: 'Choose the physical compute and storage arrangement: hyperconverged combines them, rack-aware spans two racks, disaggregated separates compute from storage, and multi-rack uses a prescriptive rack design. Choose from workload, resilience and scale requirements, then validate the exact supported OEM configuration.',
  externalStorage: 'Attach a supplemental external SAN to a hyperconverged cluster. The diagram shows the storage fabric and array while keeping local storage. Connected host pricing becomes L2 and Azure Hybrid Benefit no longer applies. Validate eligibility; SAN capacity, cost and workload allocation are sized separately, and local workload sizing is unchanged.',
  dataResidency: 'Require customer data and operations to remain within an approved jurisdiction. This flag records a requirement; it does not prove compliance. In Connected mode, also assess management metadata sent to Azure.',
  operatorSovereignty: 'Require an approved sovereign or customer-controlled operator. Validate operational access, personnel, contracts and jurisdiction separately; selecting this does not certify sovereignty.',
  airGap: 'Require no dependency on public-cloud connectivity. Connected mode conflicts with this requirement. Validate how disconnected updates, identity and support will operate.',
  keyControl: 'Require customer control of encryption keys. Validate ownership, access, rotation and recovery. Disconnected operations need a local key-management approach.',
  catalogConfigurationId: 'The configuration ID within a catalog model, selected from the dated official catalog snapshot. Capabilities are checked for this configuration, not inferred from its manufacturer or model alone.',
  dr: 'Add a secondary datacenter and preliminary recovery capacity. Select this when workloads require recovery at another site; validate the actual replication and failover solution separately.',
  drStrategy: 'Full capacity models as many recovery nodes as primary nodes. Warm standby models 35% of the primary node count, rounded up to at least one. This is a planning assumption, not a guarantee that recovery targets will be met.',
  replication: 'Asynchronous replication may lose recent changes; synchronous replication depends on latency and supported storage/application behavior; backup/restore recovers from backups. This choice describes the design and does not simulate replication performance.',
  rpo: 'Recovery Point Objective: the maximum acceptable age of lost data, in minutes. An RPO of 60 means the business can tolerate losing up to one hour of changes. Agree it with workload owners; this input does not calculate replication capacity.',
  rto: 'Recovery Time Objective: the target time to restore service, in minutes. Include detection, failover, restore and application startup. This records a target, not a measured recovery time.',
  bandwidth: 'Planned bandwidth between sites, in Gbps. Estimate it from changed data, replication windows and other traffic. The designer records this value but does not calculate whether it meets RPO/RTO.',
  vm: 'Number of virtual machines to host. A count above zero adds Azure Local VMs to the architecture; zero removes them. Use an inventory or forecast. CPU, memory and disk demand are calculated using the per-VM values, so group similarly sized workloads for a useful estimate.',
  vcpu: 'Virtual CPUs assigned to each VM. Start from application requirements or measured usage. Total VM vCPU demand is VM count multiplied by this value, then adjusted for growth and the vCPU-to-core ratio.',
  ram: 'Memory assigned to each VM, in GB. Use workload requirements and measurements. VM memory demand is multiplied by VM count and the growth factor.',
  disk: 'Planned disk capacity per VM, in GB. VM count and growth convert this to usable storage demand. Protection overhead and storage headroom are applied separately.',
  k8s: 'Add Kubernetes (AKS) to the architecture and include its CPU and memory demand in infrastructure sizing. Turning this off removes AKS and its demand. Single-site mode does not separately size worker nodes or Kubernetes persistent storage; in multi-site mode each Kubernetes profile has an explicit persistent-storage (GB) input that is added to storage demand.',
  k8sCpu: 'Total vCPU demand for Kubernetes, not a per-pod value. Use a workload inventory and load tests. Growth and the same vCPU-to-core ratio are applied when calculating physical CPU demand.',
  k8sRam: 'Total Kubernetes memory demand in GB. Use workload requests and measured peak usage. The growth factor also applies to this demand.',
  growth: 'Expected increase in workload demand over the planning period. A value of 20% multiplies VM CPU, memory, disk and included Kubernetes CPU/memory demand by 1.2.',
  ratio: 'Number of virtual CPUs planned per physical core. A ratio of 4 divides vCPU demand by four. Higher ratios assume more CPU sharing; use measured simultaneous load rather than assuming all workloads can be overcommitted.',
  cores: 'Physical CPU cores per server, not virtual CPUs or threads. Use the exact server configuration. This affects CPU sizing and the illustrative per-core licensing estimate.',
  nodeRam: 'Installed memory per server, in GB. The model subtracts a fixed 48 GB reference overhead before applying target utilization. Validate actual platform overhead for your configuration.',
  nodeRaw: 'Raw storage capacity per node before data-protection overhead and free-space reserve, in TB. Use the capacity available to the planned storage pool. External SAN designs require separate validation of the storage bill of materials.',
  util: 'Planned maximum use of CPU and available memory when sizing nodes. At 70%, the model uses 70% of each core capacity and of memory remaining after platform overhead. Lower targets leave more operating margin.',
  headroom: 'Percentage of storage capacity kept free after protection overhead. With 25% headroom, only 75% is planned for use, so required raw capacity is divided by 0.75. This is separate from storage efficiency and GPU headroom.',
  failureReserve: 'Extra workload nodes added when VM or Kubernetes demand exists. Choose from your failure and maintenance policy. This adds capacity but does not simulate quorum, failover or all topology constraints.',
  storageEfficiency: 'Percentage of raw storage that remains usable after mirroring, parity or other protection overhead, before storage headroom. At 50%, 10 TB usable needs 20 TB raw; with 25% headroom it needs about 26.7 TB raw. Choose from your actual resiliency configuration. Rack-aware topology uses a calculated reference efficiency instead of this input.',
  nodesPerRack: 'Planned workload nodes per rack, used to estimate rack counts. Choose using power, cooling, space and fault-domain requirements. Multi-rack also includes a separate network/SAN rack.',
  rackLatency: 'Round-trip network latency between racks, in milliseconds. Use measurements under realistic load; the designer flags rack-aware RTT above 1 ms as a blocker.',
  rackNic: 'Planned storage-network NIC speed, in Gbps. Choose from the supported hardware and storage-network design. This input is descriptive and does not simulate throughput.',
  tenancy: 'Choose whether workloads belong to one tenant, use dedicated capacity per tenant, or share logically isolated capacity. Validate isolation, access and release-specific eligibility; the designer does not certify tenant isolation.',
  tenantCount: 'Number of tenants to represent. This updates tenant labels and isolation structure; it does not automatically multiply workload or node demand. Enter the total workload demand separately.',
  services: 'Select the services your workloads require. Availability depends on operating mode; unavailable selections produce findings. Confirm exact release support rather than treating a diagram as approval.',
  ai: 'Select the AI capabilities you need to show their pipelines and dependencies. GPU sizing uses the chosen inference model and demand; it does not separately size every training, speech or document-processing pipeline.',
  modelCategory: 'Filter inference models by small language model, large language model or reasoning model. Choose according to task quality, latency and resource needs; category alone does not determine hardware support.',
  model: 'Choose a model suited to your task and validate quality with representative prompts. Check the displayed runtime, GPU memory and availability, then confirm its current catalog entry. An estimate requires an exact model/GPU benchmark.',
  embeddingModel: 'Converts content into vectors for semantic search and retrieval. Choose using language coverage, retrieval quality and runtime compatibility. Its additional GPU demand is not separately benchmarked by this designer.',
  speechModel: 'Choose for your speech task, languages and runtime compatibility. Validate accuracy and latency using representative audio. Speech performance is not separately included in the inference GPU estimate.',
  guardrailModel: 'Choose an optional model for safety or policy checks around inference. Validate your policy and runtime integration. Its latency and resource overhead are not separately included in GPU sizing.',
  gpu: 'Choose a GPU only after checking model/runtime compatibility, GPU memory for model weights and request context, and the exact OEM server, assignment method, power and cooling. Benchmark your workload against latency and concurrency targets. This designer only has NVIDIA A10 estimates for matching published models at up to 8 concurrent requests. Other choices remain unverified unless you enter a measured count; a listed GPU is not hardware approval.',
  gpuPerNode: 'Physical GPU cards installed per GPU-equipped server. Choose from the exact supported OEM configuration, power and cooling limits. GPU node count is the total GPU count divided by this value, rounded up; it does not model splitting a model across cards.',
  concurrent: 'Peak concurrency means inference requests being processed at the same time, not total registered users. Estimate from peak traffic and request duration, then load-test. The reference throughput demand is concurrency times output tokens divided by target seconds. Published A10 brackets cover 1, 2, 4 and 8 concurrent requests.',
  outputTokens: 'Expected generated tokens per response. A token is a model-dependent piece of text, not necessarily a word. Use measured response lengths; longer answers increase throughput demand. Input/context tokens are not separately sized here.',
  latency: 'Target seconds to generate the planned output per request. For 8 concurrent requests, 500 output tokens and 20 seconds, reference demand is 200 tokens/s. This is a simplified generation target, not a full end-to-end latency simulation.',
  gpuHeadroom: 'Percentage of benchmark throughput reserved as operating margin. At 20%, sizing uses only 80% of measured throughput, which may increase replicas. Choose using variability and load tests. It is not GPU memory reserve and is separate from spare replicas.',
  gpuReserve: 'Extra single-GPU serving replicas added after benchmark demand and headroom sizing. One spare adds one GPU in this reference model. Choose for maintenance or failure capacity; this does not guarantee failover or availability.',
  gpuManual: 'Total physical GPU count entered manually. Zero uses the benchmark estimate when one exists; without a matching benchmark, zero leaves quantity unverified. A positive value replaces the estimate, including its spare allowance. Validate it with load tests and hardware support.',
  oem: 'Server manufacturer. Choose an eligible configuration in the official Azure Local catalog. A manufacturer name alone does not verify the exact server or GPU bill of materials.',
  sku: 'Exact server model or stock-keeping unit. Match it to the OEM bill of materials and catalog entry, including CPU, storage, NICs and GPUs.',
  catalogId: 'The official Azure Local catalog model/platform identifier, filled from catalog selection. A configuration has its own separate ID. Matching IDs establishes a dated catalog match, not certification of the exact hardware or complete design.',
  pricePath: 'Choose your licensing purchase route. Microsoft purchase uses published L1/L2 host rates unless overridden. An OEM licence covers the L1 host fee, but a hyperconverged external-storage attachment adds the published $10/core/month fee. Other OEM L2 agreements require a quote. OEM licence purchase costs are separate.',
  pricingMode: 'Published rates automatically selects the USD host fee from operating mode, topology and external storage. Manual quote uses the rate you enter. Disconnected L3 and unconfirmed pricing cases always need a quote. This is not a live rate feed; check the linked pricing page and your agreement.',
  licenseRate: 'Quoted USD host service fee per physical core per month, applied to modeled primary, recovery and management cores before discount. Leave blank when no quote is available; annual cost and TCO will stay undetermined. Enter zero only for an explicitly quoted fee waiver. Confirm which cores your agreement bills.',
  hardwarePerNode: 'One-time USD hardware cost per server, applied to primary, recovery and management nodes. Enter GPU card costs separately to avoid double counting.',
  gpuPerUnit: 'One-time USD cost per physical GPU, multiplied by the benchmark estimate or manual count. Unknown GPU quantities do not contribute a GPU hardware cost, so the estimate may be incomplete.',
  supportAnnual: 'Annual USD support cost for the whole design, not per node. Obtain it from vendor or support quotes.',
  serviceAnnual: 'Annual USD services cost for the whole design, added to recurring costs. Include only costs not already counted elsewhere.',
  energyAnnual: 'Annual USD facilities cost for the whole design, such as electricity and cooling. Use measured power and local tariffs; the designer does not calculate power consumption.',
  term: 'Planning period in years. Total cost of ownership is one-time hardware cost plus annual recurring costs multiplied by this term. Financing, inflation and depreciation are not modeled.',
  managementNodes: 'Dedicated nodes for the disconnected local control plane, separate from workload nodes. Zero uses a reference minimum of three; values below three still model three. Verify current control-plane capacity and hardware requirements.',
  ahub: 'Apply Azure Hybrid Benefit only for eligible cloud-connected hyperconverged deployments with no external storage (L1). It waives the host service fee; L2 and disconnected L3 are not eligible. Confirm Windows Server Datacenter with active Software Assurance through EA or CSP and the current licence-exchange terms.',
  discount: 'Percentage reduction applied to the illustrative monthly base-core licensing cost. It does not reduce hardware or other annual costs. Use approved commercial terms.',
};

export function FieldHelp({ k, label }: { k: keyof Design; label: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={(_, data) => setOpen(data.open)} positioning={{ position: 'above', align: 'start' }}>
      <PopoverTrigger disableButtonEnhancement>
        <button type="button" className="field-help-trigger" aria-label={`Help for ${label}`}>?</button>
      </PopoverTrigger>
      <PopoverSurface className="field-help-surface" role="dialog" aria-label={`${label} explanation`}>
        <div className="field-help-heading">
          <strong>{label}</strong>
          <button type="button" className="icon-btn" aria-label="Close explanation" onClick={() => setOpen(false)}>x</button>
        </div>
        <p>{explanations[k]}</p>
      </PopoverSurface>
    </Popover>
  );
}

export function FieldLabel({ k, label, unit, htmlFor, id }: { k: keyof Design; label: string; unit?: string; htmlFor?: string; id?: string }) {
  const text = <>{label}{unit && <span className="unit"> ({unit})</span>}</>;
  return (
    <div className="field-label-row">
      {htmlFor ? <label htmlFor={htmlFor}>{text}</label> : <span className="label" id={id}>{text}</span>}
      <FieldHelp k={k} label={label} />
    </div>
  );
}
