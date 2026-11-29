import { sanitizeDesign, type Design } from './design';
import { catalog, LEGACY_SERVICE_NAMES } from './catalog/services';
import { modelByName } from './catalog/models';

export const STORAGE_KEY = 'spcd-v12';
const LEGACY_KEYS = ['spcd-v11', 'spcd-v7'] as const;

/** Maps the key names used by the v11 build to the current schema. */
const V11_KEYS: Record<string, keyof Design> = {
  tenants: 'tenantCount',
  raw: 'nodeRaw',
  eff: 'storageEfficiency',
  concurrency: 'concurrent',
  output: 'outputTokens',
  seconds: 'latency',
  price: 'hardwarePerNode',
  rate: 'licenseRate',
  annual: 'serviceAnnual',
  years: 'term',
};

export function migrateLegacy(raw: Record<string, unknown>): Design {
  const mapped: Record<string, unknown> = { ...raw };
  for (const [from, to] of Object.entries(V11_KEYS)) {
    if (from in raw && !(to in raw)) mapped[to] = raw[from];
  }
  if (Array.isArray(raw.services)) {
    const known = new Set(catalog.map((s) => s.label));
    mapped.services = (raw.services as string[]).map((s) => LEGACY_SERVICE_NAMES[s] ?? s).filter((s) => known.has(s));
  }
  // v11 allowed any model category for the inference model; keep non-chat models in their dedicated role.
  const spec = typeof raw.model === 'string' ? modelByName(raw.model) : undefined;
  if (spec && !['SLM', 'LLM', 'Reasoning'].includes(spec.category)) {
    delete mapped.model;
    delete mapped.modelCategory;
    if (spec.category === 'Speech') mapped.speechModel = spec.name;
    if (spec.category === 'Embeddings') mapped.embeddingModel = spec.name;
    if (spec.category === 'Guardrails') mapped.guardrailModel = spec.name;
  }
  return sanitizeDesign(mapped);
}

export function loadDesign(storage: Pick<Storage, 'getItem'> = localStorage): Design | null {
  try {
    const current = storage.getItem(STORAGE_KEY);
    if (current) return sanitizeDesign(JSON.parse(current));
    for (const key of LEGACY_KEYS) {
      const old = storage.getItem(key);
      if (old) return migrateLegacy(JSON.parse(old));
    }
  } catch {
    /* corrupted storage falls back to defaults */
  }
  return null;
}

export function saveDesign(d: Design, storage: Pick<Storage, 'setItem'> = localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(d));
  } catch {
    /* storage may be unavailable (private mode) */
  }
}
