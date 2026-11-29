import type { Design } from './design';

export const PRICING_SOURCE = 'https://azure.microsoft.com/en-us/pricing/details/azure-local/';
export const PRICING_CHECKED = '2026-11-29';
export const PRICING_MODES = ['Published rates', 'Manual quote'] as const;

export interface HostPricing {
  tier: 'L1' | 'L2' | 'L3' | null;
  description: string;
  rate: number | null;
  source: 'Published USD rate' | 'Manual quote' | 'Quote required' | 'Azure Hybrid Benefit' | 'OEM licence';
  ahbEligible: boolean;
  ahbApplied: boolean;
  manualRequired: boolean;
}

/** Published USD host fees, not agreement-specific quotes or runtime price lookups. */
export function hostPricing(d: Design): HostPricing {
  const external = d.topology === 'Hyperconverged' && d.externalStorage;
  const tier: HostPricing['tier'] = d.mode === 'Disconnected' ? 'L3'
    : d.topology === 'Multi-rack' || d.topology === 'Disaggregated' || external ? 'L2'
    : d.topology === 'Hyperconverged' ? 'L1' : null;
  const description = tier === 'L3' ? 'Disconnected operations with a locally hosted control plane'
    : tier === 'L2' ? 'Multi-rack, disaggregated, or hyperconverged with external storage'
    : tier === 'L1' ? 'Cloud-connected hyperconverged with no external storage'
    : 'Rack-aware pricing classification requires confirmation';
  const ahbEligible = tier === 'L1';
  const ahbApplied = ahbEligible && d.ahub;
  // The pricing page explicitly describes the OEM attachment fee; do not assume
  // that it also prices a prescriptive multi-rack or disaggregated OEM agreement.
  const manualRequired = tier === 'L3' || tier === null || (d.pricePath === 'OEM purchase' && tier === 'L2' && !external);
  const base = { tier, description, ahbEligible, ahbApplied, manualRequired };
  if (ahbApplied) return { ...base, rate: 0, source: 'Azure Hybrid Benefit' };
  if (manualRequired || d.pricingMode === 'Manual quote') {
    return { ...base, rate: d.licenseRate, source: d.licenseRate === null ? 'Quote required' : 'Manual quote' };
  }
  if (d.pricePath === 'OEM purchase') {
    return { ...base, rate: external ? 10 : 0, source: 'OEM licence' };
  }
  return { ...base, rate: tier === 'L2' ? 20.1 : 10, source: 'Published USD rate' };
}
