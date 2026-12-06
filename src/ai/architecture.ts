import { z } from 'zod';
import { documentSchema, type ExtractedDocument } from '../documents/contracts';

export const AI_INPUT_CHARACTERS = 180_000;
const text = z.string().trim().min(1).max(4000);
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/);
const sources = z.array(z.string().min(1).max(300)).max(100);
const references = { sourceIds: sources, requirementIds: z.array(id).max(200) };
const basis = z.enum(['Document', 'Proposed', 'Unknown']);
const strings = z.array(text).max(50);

export const architectureProposalSchema = z.object({
  version: z.literal(1),
  project: z.object({ name: text, summary: text, objectives: strings, scope: strings, sourceIds: sources }).strict(),
  requirements: z.array(z.object({
    id, text, category: text, priority: z.enum(['Must', 'Should', 'Could', 'Unspecified']), sourceIds: sources.min(1),
  }).strict()).min(1).max(200),
  useCases: z.array(z.object({
    id, name: text, kind: z.enum(['AI', 'Application', 'Data and analytics', 'Integration', 'Infrastructure', 'Other']),
    objective: text, actors: strings, inputs: strings, outputs: strings, workflow: strings,
    aiDetails: z.object({
      approach: text, modelRequirements: text, dataAndRetrieval: text, evaluation: text, safeguards: text, capacityQuestions: strings,
    }).strict().nullable(),
    ...references,
  }).strict()).max(50),
  constraints: z.array(z.object({
    id, area: z.enum(['Connectivity', 'Deployment', 'Security', 'Sovereignty', 'Availability and recovery', 'Integration', 'Operations', 'Commercial', 'Other']),
    statement: text, basis, ...references,
  }).strict()).max(100),
  components: z.array(z.object({
    id, name: text, type: text, responsibility: text, deployment: text, basis, ...references,
  }).strict()).min(2).max(40),
  connections: z.array(z.object({
    id, source: id, target: id, name: text, protocol: text, data: text, security: text, basis, ...references,
  }).strict()).min(1).max(100),
  decisions: z.array(z.object({
    id, title: text, rationale: text, alternatives: strings, basis, ...references,
  }).strict()).max(80),
  assumptions: z.array(z.object({ id, statement: text, reason: text, ...references }).strict()).max(100),
  questions: z.array(z.object({ id, question: text, impact: text, ...references }).strict()).max(100),
  phases: z.array(z.object({ name: text, scope: text, exitCriteria: strings, componentIds: z.array(id).max(40) }).strict()).max(20),
  risks: z.array(z.object({ description: text, mitigation: text, sourceIds: sources }).strict()).max(50),
  sizing: z.object({ status: z.literal('Not sized'), explanation: text, requiredInputs: strings }).strict(),
}).strict();

export type ArchitectureProposal = z.infer<typeof architectureProposalSchema>;

export const architectureRequestSchema = z.object({
  documents: documentSchema.array().min(1).max(20),
  instructions: z.string().max(8000),
  previousProposal: architectureProposalSchema.nullable(),
  target: z.object({ provider: z.string().min(1).max(100), model: z.string().min(1).max(300), destination: z.url().max(2000) }).strict(),
}).strict();
export type ArchitectureRequest = z.infer<typeof architectureRequestSchema>;
export const architectureResponseSchema = z.object({
  proposal: architectureProposalSchema, warnings: z.array(z.string().max(4000)).max(100),
  model: z.string().min(1).max(300), generatedAt: z.iso.datetime(),
}).strict();
export type ArchitectureResponse = z.infer<typeof architectureResponseSchema>;
export const architectureStatusSchema = z.object({
  configured: z.boolean(), provider: z.string(), model: z.string(), destination: z.string(),
  inputCharacters: z.number().int().positive(),
}).strict();
export type ArchitectureStatus = z.infer<typeof architectureStatusSchema>;

export function architectureModelInput(request: ArchitectureRequest) {
  return {
    task: request.previousProposal ? 'Revise the entire proposal using the review instructions and original documents. Preserve unaffected requirements and cite original sources.' : 'Generate the complete conceptual architecture from these documents.',
    reviewInstructions: request.instructions,
    documents: request.documents.map((d) => ({ name: d.name, warnings: d.warnings, blocks: d.blocks })),
    previousProposal: request.previousProposal,
  };
}

export function validateArchitectureRequest(raw: unknown): ArchitectureRequest {
  const request = architectureRequestSchema.parse(raw);
  const ids = new Set<string>();
  const documentIds = new Set<string>();
  for (const document of request.documents) {
    if (documentIds.has(document.id)) throw new Error('Duplicate document identifiers.');
    documentIds.add(document.id);
    for (const block of document.blocks) {
      if (ids.has(block.id) || block.documentId !== document.id) throw new Error('Invalid or duplicate source block identifiers.');
      ids.add(block.id);
    }
  }
  if (!ids.size) throw new Error('No readable source text. Review extraction warnings; image-only documents require OCR.');
  if (JSON.stringify(architectureModelInput(request)).length > AI_INPUT_CHARACTERS) throw new Error(`AI input exceeds ${AI_INPUT_CHARACTERS.toLocaleString('en-US')} characters. Use a smaller document set; nothing is silently truncated.`);
  if (request.previousProposal) validateArchitectureProposal(request.previousProposal, request.documents);
  return request;
}

export function validateArchitectureProposal(raw: unknown, documents: ExtractedDocument[]): ArchitectureProposal {
  const proposal = architectureProposalSchema.parse(raw);
  const sourceIds = new Set(documents.flatMap((d) => d.blocks.map((b) => b.id)));
  const requirementIds = new Set(proposal.requirements.map((r) => r.id));
  const componentIds = new Set(proposal.components.map((c) => c.id));
  const checkSources = (ids: string[]) => {
    if (ids.some((source) => !sourceIds.has(source))) throw new Error('Model returned an unknown source reference.');
  };
  const collections = [proposal.requirements, proposal.useCases, proposal.constraints, proposal.components, proposal.connections, proposal.decisions, proposal.assumptions, proposal.questions];
  const allIds = collections.flatMap((collection) => collection.map((item) => item.id));
  if (allIds.length !== new Set(allIds).size) throw new Error('Model returned duplicate architecture identifiers.');
  checkSources(proposal.project.sourceIds);
  if (!proposal.project.sourceIds.length) throw new Error('Project context must cite the source documents.');
  for (const item of [...collections.flat(), ...proposal.risks]) {
    checkSources(item.sourceIds);
    if ('requirementIds' in item && item.requirementIds.some((ref) => !requirementIds.has(ref))) throw new Error('Model returned an unknown requirement reference.');
    if ('basis' in item && item.basis === 'Document' && !item.sourceIds.length) throw new Error('Document facts must cite their source blocks.');
  }
  for (const useCase of proposal.useCases) {
    if (useCase.kind === 'AI' && !useCase.aiDetails) throw new Error('AI use cases must include their design details and capacity questions.');
    if (useCase.kind !== 'AI' && useCase.aiDetails) throw new Error('Non-AI use cases must not be forced into an AI design.');
  }
  const adjacent = new Map(proposal.components.map((c) => [c.id, new Set<string>()]));
  for (const edge of proposal.connections) {
    if (!componentIds.has(edge.source) || !componentIds.has(edge.target) || edge.source === edge.target) throw new Error('Model returned an invalid architecture connection.');
    adjacent.get(edge.source)!.add(edge.target);
    adjacent.get(edge.target)!.add(edge.source);
  }
  const reached = new Set<string>();
  const pending = [proposal.components[0].id];
  while (pending.length) {
    const current = pending.pop()!;
    if (reached.has(current)) continue;
    reached.add(current);
    pending.push(...adjacent.get(current)!);
  }
  if (reached.size !== componentIds.size) throw new Error('Model returned disconnected components; every component must participate in the architecture.');
  for (const phase of proposal.phases)
    if (phase.componentIds.some((ref) => !componentIds.has(ref))) throw new Error('Model returned an unknown component in a delivery phase.');
  return proposal;
}

export function uncoveredRequirements(proposal: ArchitectureProposal) {
  const covered = new Set([...proposal.components, ...proposal.connections, ...proposal.constraints, ...proposal.decisions, ...proposal.questions].flatMap((item) => item.requirementIds));
  return proposal.requirements.filter((r) => !covered.has(r.id));
}
