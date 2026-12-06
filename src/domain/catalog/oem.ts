import type { Design } from '../design';
import rawSnapshot from './oem-catalog.json' with { type: 'json' };
import { oemSnapshotSchema, type CatalogConfiguration, type CatalogPlatform, type OemSnapshot } from './oemSnapshot';

export const OEM_CATALOG_URL = 'https://azurelocalsolutions.azure.microsoft.com/';
export const oemCatalog = oemSnapshotSchema.parse(rawSnapshot);
const DAY = 86_400_000;
const aliases: Record<string, string> = { dell: 'dell technologies', hpe: 'hewlett packard enterprise' };
export const manufacturerKey = (name: string) => aliases[name.trim().toLowerCase()] ?? name.trim().toLowerCase();
export const catalogUrl = (platform: CatalogPlatform) => `${OEM_CATALOG_URL}#/catalog/details/${platform.id}`;

export function catalogModels(manufacturer: string, search = '', snapshot = oemCatalog): CatalogPlatform[] {
  const text = search.trim().toLowerCase();
  return snapshot.platforms.filter((p) => manufacturerKey(p.manufacturer) === manufacturerKey(manufacturer) && p.model.toLowerCase().includes(text))
    .sort((a, b) => a.model.localeCompare(b.model));
}

export type OemQualification =
  | { status: 'Incomplete' | 'Not found'; message: string }
  | { status: 'Catalog matched'; message: string; platform: CatalogPlatform; configuration: CatalogConfiguration | null; evidence: string };

export function qualifyOEM(manufacturer: string, sku: string, solutionId: string, configurationId = '', snapshot = oemCatalog): OemQualification {
  if (!manufacturer || manufacturer === 'Not selected' || !sku.trim() || !solutionId.trim())
    return { status: 'Incomplete', message: 'Select an OEM and catalog model, then choose its hardware configuration.' };
  const platform = snapshot.platforms.find((p) => p.id === solutionId.trim()
    && manufacturerKey(p.manufacturer) === manufacturerKey(manufacturer) && p.model.toLowerCase() === sku.trim().toLowerCase());
  if (!platform) return { status: 'Not found', message: 'OEM, model and solution ID do not match this dated catalog snapshot. Check the official catalog; this is not proof that hardware is unsupported.' };
  const configuration = platform.configurations.find((c) => c.id === configurationId) ?? null;
  if (configurationId && !configuration)
    return { status: 'Not found', message: 'The configuration ID does not belong to this catalog model. Choose a configuration from the model list.' };
  return {
    status: 'Catalog matched', platform, configuration, evidence: catalogUrl(platform),
    message: configuration ? 'Model and configuration IDs match the catalog snapshot. This is not certification of the complete design.'
      : 'Model ID matches the catalog snapshot. Select a configuration before checking capabilities.',
  };
}

export interface CatalogCheck {
  name: string;
  status: 'Listed' | 'Not listed' | 'Unknown' | 'Not required';
  message: string;
}

export function assessOEM(d: Design, options: { snapshot?: OemSnapshot; now?: number; gpuModels?: readonly string[] } = {}) {
  const snapshot = options.snapshot ?? oemCatalog;
  const qualification = qualifyOEM(d.oem, d.sku, d.catalogId, d.catalogConfigurationId, snapshot);
  const configuration = qualification.status === 'Catalog matched' ? qualification.configuration : null;
  const checked = Date.parse(snapshot.checkedAt);
  const now = options.now ?? Date.now();
  const stale = now - checked > 14 * DAY || checked > now + 5 * 60_000;
  const checks: CatalogCheck[] = [];
  const add = (name: string, status: CatalogCheck['status'], message: string) => checks.push({ name, status, message });
  const capability = (name: string, values: string[] | null | undefined, required: string) => {
    add(name, values == null ? 'Unknown' : values.includes(required) ? 'Listed' : 'Not listed',
      values == null ? 'Configuration-level metadata is missing.' : values.includes(required)
        ? 'Listed for the selected configuration; confirm the exact OEM bill of materials.' : 'Not listed for the selected configuration. Confirm with the OEM before proceeding.');
  };
  if (d.mode === 'Disconnected') {
    capability('Disconnected operations', configuration?.capabilities, 'DisconnectedOperations');
    const roles = configuration?.disconnectedRoles;
    const management = roles?.some((role) => /management/i.test(role));
    add('Dedicated management cluster role', !roles?.length ? 'Unknown' : management ? 'Listed' : 'Not listed',
      !roles?.length ? 'No explicit management-cluster role is published in this snapshot. A disconnected-capable workload configuration does not establish management-cluster eligibility.'
        : management ? 'An explicit management role is listed. Procure and validate the dedicated management cluster separately.'
          : `Published roles: ${roles.join(', ')}. Verify separate management-cluster hardware.`);
  } else add('Disconnected operations', 'Not required', 'The selected operating mode is Connected.');
  const architecture = configuration?.architecture;
  if (['Hyperconverged', 'Disaggregated'].includes(d.topology) && architecture) {
    add('Topology', architecture === d.topology ? 'Listed' : 'Not listed', `Catalog architecture: ${architecture}. Exact cluster, storage and networking arrangements still require OEM confirmation.`);
  } else add('Topology', 'Unknown', 'This snapshot does not establish support for the exact selected topology. Rack-aware and multi-rack designs require specific engineering/OEM evidence.');
  const gpuModels = options.gpuModels ?? (d.ai.length ? [d.gpu] : []);
  for (const gpu of [...new Set(gpuModels)]) {
    const model = gpu.replace(/^NVIDIA\s+/i, '').trim();
    const pattern = new RegExp(`\\b${model.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const models = configuration?.gpuModels;
    const listed = models?.some((value) => pattern.test(value));
    add(`GPU: ${gpu}`, configuration?.gpuSupported === false ? 'Not listed' : !models?.length ? 'Unknown' : listed ? 'Listed' : 'Not listed',
      models?.length ? `Published GPU assignment models: ${models.join('; ')}. This is not a workload-performance or GPU quantity guarantee.`
        : 'No exact GPU model list is published for this configuration.');
  }
  if (!gpuModels.length) add('GPU', 'Not required', 'No AI/GPU workloads are configured.');
  return { qualification, checks, stale, checkedAt: snapshot.checkedAt };
}
