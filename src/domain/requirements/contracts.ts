import { z } from 'zod';
import { sourceBlockSchema } from '../../documents/contracts';

export const CATEGORIES = ['Sovereignty', 'Deployment', 'Infrastructure', 'Architecture', 'Platform Services', 'AI Infrastructure', 'OEM Hardware', 'Security'] as const;
export const MAPPING_FIELDS = ['mode', 'dataResidency', 'operatorSovereignty', 'airGap', 'keyControl', 'vm', 'vcpu', 'ram', 'disk', 'growth', 'k8sCpu', 'k8sRam', 'k8sStorage', 'oem', 'sku', 'catalogId', 'services', 'ai', 'gpu', 'concurrent', 'outputTokens', 'latency', 'cores', 'nodeRam', 'nodeRaw'] as const;
export const mappingValueSchema = z.object({
  field: z.enum(MAPPING_FIELDS), value: z.union([z.string().max(2000), z.number().finite(), z.boolean()]),
});
export const requirementSchema = z.object({
  id: z.string().min(1), customerId: z.string(), category: z.enum(CATEGORIES), subcategory: z.string(),
  requirement: z.string().min(1).max(20000), requirementType: z.enum(['Mandatory', 'Optional']),
  priority: z.enum(['High', 'Medium', 'Low']),
  origin: z.enum(['Explicit', 'Inferred', 'Assumption', 'Manual']),
  confidence: z.number().min(0).max(1),
  sources: z.array(sourceBlockSchema),
  mappings: z.array(mappingValueSchema),
  status: z.enum(['Extracted', 'Accepted', 'Rejected']),
  requiresClarification: z.boolean(), clarification: z.string(), answer: z.string(),
  clusterId: z.string(), workloadId: z.string(),
});
export const requirementsSchema = z.array(requirementSchema).max(10000);
export type Requirement = z.infer<typeof requirementSchema>;
export type MappingValue = z.infer<typeof mappingValueSchema>;
export const COMPLIANCE = ['Compliant (validated)', 'Partially compliant', 'Non-compliant', 'Requires validation', 'Insufficient information'] as const;
export interface ComplianceEntry {
  requirementId: string; status: (typeof COMPLIANCE)[number]; solution: string;
  explanation: string; evidence: string; questions: string;
}
export const evidenceSchema = z.object({
  id: z.string(), requirementId: z.string(), description: z.string().min(1),
  url: z.string().refine((value) => !value || /^https:\/\//i.test(value), 'Evidence URLs must use HTTPS.'),
  scope: z.string().min(1), configuration: z.string(), reviewed: z.boolean(), reviewedAt: z.string(),
});
export type Evidence = z.infer<typeof evidenceSchema>;
