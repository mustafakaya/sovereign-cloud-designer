export const CONNECTIVITY_SOURCE = 'https://learn.microsoft.com/azure/azure-local/plan/cloud-deployment-network-considerations';
export const REGION_SOURCE = 'https://learn.microsoft.com/azure/azure-local/concepts/system-requirements-23h2#azure-requirements';
export const MULTI_RACK_SOURCE = 'https://learn.microsoft.com/azure/azure-local/multi-rack/multi-rack-overview';

export type AzureCloud = 'Azure public' | 'Azure Government';

export interface AzureRegion {
  name: string;
  cloud: AzureCloud;
  /** Marked as preview in the documentation. */
  preview?: boolean;
  /** Listed for disaggregated deployments. */
  disaggregated: boolean;
  /** Listed as an Azure Local multi-rack control-plane region. */
  multiRack: boolean;
}

/**
 * Azure regions where the Azure Local control plane is supported (hyperconverged deployments), from
 * "System requirements for Azure Local". Public regions support clusters deployed anywhere in the world.
 */
export const regions: AzureRegion[] = [
  { name: 'East US', cloud: 'Azure public', disaggregated: true, multiRack: true },
  { name: 'West Europe', cloud: 'Azure public', disaggregated: true, multiRack: false },
  { name: 'Australia East', cloud: 'Azure public', disaggregated: true, multiRack: true },
  { name: 'Southeast Asia', cloud: 'Azure public', disaggregated: true, multiRack: false },
  { name: 'India Central', cloud: 'Azure public', disaggregated: true, multiRack: false },
  { name: 'Canada Central', cloud: 'Azure public', disaggregated: true, multiRack: false },
  { name: 'Japan East', cloud: 'Azure public', disaggregated: true, multiRack: false },
  { name: 'South Central US', cloud: 'Azure public', disaggregated: true, multiRack: true },
  { name: 'US Gov Virginia', cloud: 'Azure Government', disaggregated: true, multiRack: false },
  { name: 'Azure Gov Arizona', cloud: 'Azure Government', preview: true, disaggregated: false, multiRack: false },
];

export const NO_REGION = 'Not selected';
export const REGION_NAMES = [NO_REGION, ...regions.map((r) => r.name)] as [string, ...string[]];
export const regionByName = (name: string) => regions.find((r) => r.name === name);

export const TRANSPORTS = ['ExpressRoute', 'Site-to-site VPN'] as const;
export type Transport = (typeof TRANSPORTS)[number];

export interface ConnectivityOption {
  id: string;
  proxy: boolean;
  arcGateway: boolean;
  privatePath: boolean;
  /** Perimeter firewall allow-list size described in the documentation. */
  allowList: string;
  summary: string;
}

/** The five outbound connectivity topologies from "Network considerations for cloud deployments of Azure Local". */
export const connectivityOptions: ConnectivityOption[] = [
  { id: 'Direct outbound', proxy: false, arcGateway: false, privatePath: false, allowList: 'More than 100 FQDNs', summary: 'Nodes reach Azure directly over the internet. Best for labs or small isolated environments.' },
  { id: 'Enterprise proxy', proxy: true, arcGateway: false, privatePath: false, allowList: 'More than 100 FQDNs', summary: 'All host HTTP/HTTPS goes through the corporate proxy. SSL inspection must be disabled for Azure Local endpoints.' },
  { id: 'Arc gateway', proxy: false, arcGateway: true, privatePath: false, allowList: 'Fewer than 30 endpoints', summary: 'Arc gateway tunnels HTTPS traffic to allowed Azure endpoints.' },
  { id: 'Enterprise proxy + Arc gateway', proxy: true, arcGateway: true, privatePath: false, allowList: 'Fewer than 30 endpoints', summary: 'Recommended for new production deployments on a public path: central proxy policy and a minimal allow list.' },
  { id: 'Private path', proxy: true, arcGateway: true, privatePath: true, allowList: 'Private connection', summary: 'Recommended when policy prohibits outbound traffic over the public internet. Azure Firewall explicit proxy and Arc gateway over ExpressRoute or a site-to-site VPN.' },
];

export const CONNECTIVITY_IDS = connectivityOptions.map((o) => o.id) as [string, ...string[]];
export const connectivityById = (id: string) => connectivityOptions.find((o) => o.id === id) ?? connectivityOptions[3];
