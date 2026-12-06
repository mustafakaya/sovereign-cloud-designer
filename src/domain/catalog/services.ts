import type { Design, Mode } from '../design';

export type Status = 'Available' | 'Preview / planned' | 'Requires validation' | 'Not available' | 'Unknown';
export type Placement = 'azure' | 'datacenter' | 'platform';
export type ServiceCategory = 'Platform' | 'Data & apps' | 'AI' | 'Security & governance' | 'Management' | 'Resilience';

export interface Service {
  label: string;
  icon: string;
  placement: Placement;
  category: ServiceCategory;
  connected: Status;
  disconnected: Status;
  note?: string;
}

const s = (
  label: string,
  icon: string,
  placement: Placement,
  category: ServiceCategory,
  connected: Status,
  disconnected: Status,
  note?: string,
): Service => ({ label, icon, placement, category, connected, disconnected, note });

/**
 * Merged from the previous engine catalog (availability matrix) and the previous data catalog (placement).
 * Anything that is not explicitly known stays 'Requires validation' / 'Unknown'.
 */
export const catalog: Service[] = [
  s('Azure Local VMs', 'vm.svg', 'platform', 'Platform', 'Available', 'Available'),
  s('AKS', 'aks.svg', 'platform', 'Platform', 'Available', 'Requires validation', 'Check current release and deployment type.'),
  s('Container Registry', 'acr.svg', 'datacenter', 'Platform', 'Available', 'Available', 'Disconnected uses local ACR, not public ACR.'),
  s('Azure Arc', 'azure-arc.svg', 'azure', 'Management', 'Available', 'Requires validation', 'Disconnected uses local Arc-enabled services, not public cloud Arc.'),
  s('Azure Monitor', 'monitor.svg', 'azure', 'Management', 'Available', 'Not available', 'Use supported local monitoring such as SCOM.'),
  s('Azure Update Manager', 'updates.svg', 'azure', 'Management', 'Available', 'Not available', 'Disconnected uses an offline update repository.'),
  s('Local monitoring (SCOM)', 'monitor.svg', 'datacenter', 'Management', 'Requires validation', 'Available'),
  s('Azure Policy', 'policy.svg', 'azure', 'Security & governance', 'Available', 'Available', 'Local policy implementation for disconnected.'),
  s('Defender for Cloud', 'defender.svg', 'azure', 'Security & governance', 'Available', 'Not available'),
  s('Microsoft Entra ID', 'entra.svg', 'azure', 'Security & governance', 'Available', 'Not available', 'Disconnected relies on local identity (AD DS / AD FS).'),
  s('Azure Key Vault', 'key-vault.svg', 'azure', 'Security & governance', 'Available', 'Not available', 'Local key management requires validation.'),
  s('Network Security Groups', 'azure-local.svg', 'datacenter', 'Security & governance', 'Available', 'Available'),
  s('Trusted Launch VMs', 'vm.svg', 'datacenter', 'Security & governance', 'Available', 'Available'),
  s('Confidential VMs', 'vm.svg', 'datacenter', 'Security & governance', 'Requires validation', 'Requires validation'),
  s('Confidential GPUs', 'ai.svg', 'datacenter', 'Security & governance', 'Preview / planned', 'Preview / planned'),
  s('SQL Server (IaaS)', 'sql-mi.svg', 'datacenter', 'Data & apps', 'Available', 'Available'),
  s('SQL Managed Instance', 'sql-mi.svg', 'datacenter', 'Data & apps', 'Available', 'Not available'),
  s('DocumentDB', 'storage.svg', 'datacenter', 'Data & apps', 'Requires validation', 'Requires validation'),
  s('Blob Storage on Azure Local', 'storage.svg', 'datacenter', 'Data & apps', 'Preview / planned', 'Preview / planned'),
  s('Microsoft 365 Local', 'azure-local.svg', 'datacenter', 'Data & apps', 'Requires validation', 'Requires validation', 'Customer eligibility and service prerequisites.'),
  s('GitHub Enterprise Local', 'azure-local.svg', 'datacenter', 'Data & apps', 'Preview / planned', 'Preview / planned'),
  s('Azure Virtual Desktop', 'avd.svg', 'azure', 'Data & apps', 'Available', 'Not available'),
  s('Azure IoT Operations', 'iot.svg', 'datacenter', 'Data & apps', 'Available', 'Not available'),
  s('Image marketplace', 'vm.svg', 'azure', 'Data & apps', 'Available', 'Not available'),
  s('External SAN', 'san-array.svg', 'datacenter', 'Platform', 'Available', 'Available', 'Only on eligible disaggregated architectures.'),
  s('Foundry Local', 'ai.svg', 'datacenter', 'AI', 'Available', 'Available', 'Model and GPU support must be checked separately.'),
  s('Local Agentic Retrieval', 'ai.svg', 'datacenter', 'AI', 'Requires validation', 'Requires validation'),
  s('AI Video Indexer', 'ai.svg', 'datacenter', 'AI', 'Available', 'Preview / planned'),
  s('Azure Site Recovery', 'asr.svg', 'azure', 'Resilience', 'Available', 'Preview / planned'),
  s('Azure Backup', 'storage.svg', 'azure', 'Resilience', 'Available', 'Not available', 'Disconnected control-plane backup is not Azure VM backup.'),
];

export const serviceByLabel = (label: string): Service | undefined => catalog.find((x) => x.label === label);
export const statusIn = (svc: Service, mode: Mode): Status => (mode === 'Connected' ? svc.connected : svc.disconnected);
export const SECURITY_CATEGORY: ServiceCategory = 'Security & governance';
export const WORKLOAD_SERVICES: readonly string[] = ['Azure Local VMs', 'AKS'];

export function servicesForDesign(d: Pick<Design, 'services' | 'vm' | 'k8s'>): string[] {
  return [
    ...d.services.filter((label) => !WORKLOAD_SERVICES.includes(label)),
    ...(d.vm > 0 ? ['Azure Local VMs'] : []),
    ...(d.k8s ? ['AKS'] : []),
  ];
}

/** Baseline Azure-hosted management services shown in the connected control plane. */
export const CONNECTED_BASELINE = ['Azure Arc', 'Azure Monitor', 'Defender for Cloud', 'Microsoft Entra ID', 'Azure Policy', 'Azure Update Manager'];

/** Names used by earlier versions of the app, mapped to current catalog labels when migrating saved designs. */
export const LEGACY_SERVICE_NAMES: Record<string, string> = {
  'AKS on Azure Local': 'AKS',
  'SQL Server': 'SQL Server (IaaS)',
  'Microsoft Defender for Cloud': 'Defender for Cloud',
  'Update Manager': 'Azure Update Manager',
};
