import { create } from 'zustand';
import { initial, type Design } from '../domain/design';
import { loadDesign, saveDesign } from '../domain/persistence';

interface DesignState {
  design: Design;
  transient: boolean;
  previous: Design | null;
  beginImport: (design: Design) => void;
  leaveImport: () => void;
  set: <K extends keyof Design>(key: K, value: Design[K]) => void;
  patch: (patch: Partial<Design>) => void;
  replace: (design: Design) => void;
  reset: () => void;
}

const hasStorage = typeof localStorage !== 'undefined';

export const useDesign = create<DesignState>((set) => ({
  design: (hasStorage ? loadDesign() : null) ?? initial,
  transient: false,
  previous: null,
  beginImport: (design) => set((s) => ({ design, transient: true, previous: s.transient ? s.previous : s.design })),
  leaveImport: () => set((s) => ({ design: s.previous ?? initial, transient: false, previous: null })),
  set: (key, value) => set((s) => ({ design: { ...s.design, [key]: value } })),
  patch: (patch) => set((s) => ({ design: { ...s.design, ...patch } })),
  replace: (design) => set({ design }),
  reset: () => set({ design: initial }),
}));

if (hasStorage) useDesign.subscribe((s, prev) => !s.transient && !prev.transient && s.design !== prev.design && saveDesign(s.design));
