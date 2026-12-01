import type { ExtractedDocument } from '../documents/contracts';
import { requirementsSchema, type Requirement } from '../domain/requirements/contracts';
import type { Design } from '../domain/design';
import { sourceBlockSchema } from '../documents/contracts';
import { z } from 'zod';

const envelope = <T extends z.ZodType>(result: T) => z.object({ version: z.literal(1), result, warnings: z.array(z.string().max(2000)).max(1000) }).strict();
export const providerResponses = {
  analyzeDocument: envelope(requirementsSchema),
  extractRequirements: envelope(requirementsSchema),
  normalizeRequirements: envelope(requirementsSchema),
  identifyConflicts: envelope(z.array(z.object({ requirementIds: z.array(z.string()), reason: z.string().max(10000) }).strict())),
  generateClarifications: envelope(z.array(z.object({ requirementId: z.string(), question: z.string().max(10000) }).strict())),
  mapRequirementsToDesign: envelope(requirementsSchema),
  generateArchitectureExplanation: envelope(z.string().max(100000)),
  assessCompliance: envelope(z.array(z.object({ requirementId: z.string(), proposal: z.string().max(10000) }).strict())),
};

export interface ProviderContext {
  signal: AbortSignal;
  documents: ExtractedDocument[];
  requirements: Requirement[];
  design: Design;
}
export interface ProviderResult<T> { version: 1; result: T; warnings: string[] }
export interface RequirementsProvider {
  analyzeDocument(context: ProviderContext): Promise<ProviderResult<Requirement[]>>;
  extractRequirements(context: ProviderContext): Promise<ProviderResult<Requirement[]>>;
  normalizeRequirements(context: ProviderContext): Promise<ProviderResult<Requirement[]>>;
  identifyConflicts(context: ProviderContext): Promise<ProviderResult<{ requirementIds: string[]; reason: string }[]>>;
  generateClarifications(context: ProviderContext): Promise<ProviderResult<{ requirementId: string; question: string }[]>>;
  mapRequirementsToDesign(context: ProviderContext): Promise<ProviderResult<Requirement[]>>;
  generateArchitectureExplanation(context: ProviderContext): Promise<ProviderResult<string>>;
  assessCompliance(context: ProviderContext): Promise<ProviderResult<{ requirementId: string; proposal: string }[]>>;
}

export function validateProviderRequirements(raw: unknown, context: ProviderContext) {
  const result = requirementsSchema.parse(raw);
  const blocks = new Map(context.documents.flatMap((d) => d.blocks).map((b) => [b.id, b]));
  for (const requirement of result) {
    if (requirement.status !== 'Extracted' || requirement.origin !== 'Explicit') throw new Error('Providers may propose extracted requirements only; approval remains local.');
    for (const source of requirement.sources) {
      const original = blocks.get(source.id);
      if (!original || JSON.stringify(sourceBlockSchema.parse(original)) !== JSON.stringify(source)) throw new Error('Provider returned an unknown or altered source reference.');
    }
    if (!requirement.sources.length) throw new Error('Provider requirements must cite supplied source blocks.');
  }
  return result;
}
