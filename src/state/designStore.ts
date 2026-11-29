import { create } from 'zustand';
import { initial, type Design } from '../domain/design';
import { loadDesign, saveDesign } from '../domain/persistence';

interface DesignState {
  design: Design;
  set: <K extends keyof Design>(key: K, value: Design[K]) => void;
  patch: (patch: Partial<Design>) => void;
  replace: (design: Design) => void;
  reset: () => void;
}

const hasStorage = typeof localStorage !== 'undefined';

export const useDesign = create<DesignState>((set) => ({
  design: (hasStorage ? loadDesign() : null) ?? initial,
  set: (key, value) => set((s) => ({ design: { ...s.design, [key]: value } })),
  patch: (patch) => set((s) => ({ design: { ...s.design, ...patch } })),
  replace: (design) => set({ design }),
  reset: () => set({ design: initial }),
}));

if (hasStorage) useDesign.subscribe((s, prev) => s.design !== prev.design && saveDesign(s.design));
