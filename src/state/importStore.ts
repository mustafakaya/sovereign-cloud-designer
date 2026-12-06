import { create } from 'zustand';
import type { ExtractedDocument } from '../documents/contracts';
import type { Evidence, Requirement } from '../domain/requirements/contracts';
import type { ArchitectureResponse } from '../ai/architecture';

interface ImportState {
  revision: number;
  open: boolean;
  documents: ExtractedDocument[];
  requirements: Requirement[];
  evidence: Evidence[];
  proposal: ArchitectureResponse | null;
  proposalVisible: boolean;
  proposalReviewed: boolean;
  setProposal: (proposal: ArchitectureResponse) => void;
  setProposalVisible: (visible: boolean) => void;
  setProposalReviewed: (reviewed: boolean) => void;
  setOpen: (open: boolean) => void;
  load: (documents: ExtractedDocument[], requirements: Requirement[]) => void;
  edit: (id: string, patch: Partial<Requirement>) => void;
  add: (requirement: Requirement) => void;
  addEvidence: (evidence: Evidence) => void;
  clear: () => void;
}
export const useImport = create<ImportState>((set) => ({
  revision: 0, open: false, documents: [], requirements: [], evidence: [], proposal: null, proposalVisible: false, proposalReviewed: false,
  setProposal: (proposal) => set({ proposal, proposalReviewed: false }),
  setProposalVisible: (proposalVisible) => set({ proposalVisible }),
  setProposalReviewed: (proposalReviewed) => set({ proposalReviewed }),
  setOpen: (open) => set({ open }),
  load: (documents, requirements) => set((s) => ({ documents, requirements, evidence: [], proposal: null, proposalVisible: false, proposalReviewed: false, revision: s.revision + 1 })),
  edit: (id, patch) => set((s) => ({ requirements: s.requirements.map((r) => r.id === id ? { ...r, ...patch } : r), evidence: s.evidence.filter((e) => e.requirementId !== id) })),
  add: (requirement) => set((s) => ({ requirements: [...s.requirements, requirement] })),
  addEvidence: (evidence) => set((s) => ({ evidence: [...s.evidence, evidence] })),
  clear: () => set((s) => ({ documents: [], requirements: [], evidence: [], proposal: null, proposalVisible: false, proposalReviewed: false, open: false, revision: s.revision + 1 })),
}));
