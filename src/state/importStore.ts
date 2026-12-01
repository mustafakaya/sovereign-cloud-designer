import { create } from 'zustand';
import type { ExtractedDocument } from '../documents/contracts';
import type { Evidence, Requirement } from '../domain/requirements/contracts';

interface ImportState {
  revision: number;
  open: boolean;
  documents: ExtractedDocument[];
  requirements: Requirement[];
  evidence: Evidence[];
  setOpen: (open: boolean) => void;
  load: (documents: ExtractedDocument[], requirements: Requirement[]) => void;
  edit: (id: string, patch: Partial<Requirement>) => void;
  add: (requirement: Requirement) => void;
  addEvidence: (evidence: Evidence) => void;
  clear: () => void;
}
export const useImport = create<ImportState>((set) => ({
  revision: 0, open: false, documents: [], requirements: [], evidence: [],
  setOpen: (open) => set({ open }),
  load: (documents, requirements) => set((s) => ({ documents, requirements, evidence: [], revision: s.revision + 1 })),
  edit: (id, patch) => set((s) => ({ requirements: s.requirements.map((r) => r.id === id ? { ...r, ...patch } : r), evidence: s.evidence.filter((e) => e.requirementId !== id) })),
  add: (requirement) => set((s) => ({ requirements: [...s.requirements, requirement] })),
  addEvidence: (evidence) => set((s) => ({ evidence: [...s.evidence, evidence] })),
  clear: () => set((s) => ({ documents: [], requirements: [], evidence: [], open: false, revision: s.revision + 1 })),
}));
