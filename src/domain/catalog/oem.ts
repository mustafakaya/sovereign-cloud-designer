export interface CatalogRecord {
  manufacturer: string;
  sku: string;
  solutionId: string;
  status: 'Verified' | 'Not verified';
  evidenceUrl: string;
  verifiedAt: string;
}

/** Intentionally empty: user-entered values never qualify hardware. Add reviewed records only with evidence. */
export const catalogRecords: CatalogRecord[] = [];
export const OEM_CATALOG_URL = 'https://azurelocalsolutions.azure.microsoft.com/';

export type OemQualification =
  | { status: 'Incomplete'; message: string }
  | { status: 'Unverified'; message: string }
  | { status: 'Verified'; message: string; evidence: string };

export function qualifyOEM(manufacturer: string, sku: string, solutionId: string): OemQualification {
  if (!manufacturer || manufacturer === 'Not selected' || !sku.trim() || !solutionId.trim()) {
    return { status: 'Incomplete', message: 'OEM, exact SKU and Azure Local catalog solution ID are required.' };
  }
  const match = catalogRecords.find(
    (r) =>
      r.manufacturer.toLowerCase() === manufacturer.toLowerCase() &&
      r.sku.toLowerCase() === sku.toLowerCase() &&
      r.solutionId === solutionId &&
      r.status === 'Verified',
  );
  return match
    ? { status: 'Verified', message: 'Exact reviewed catalog entry matched.', evidence: match.evidenceUrl }
    : {
        status: 'Unverified',
        message:
          'No reviewed exact SKU + solution ID entry exists in the local catalog. Confirm in official catalog; user-entered values do not qualify hardware.',
      };
}
