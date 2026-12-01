import { create } from 'zustand';
import type { LayerId, ScenarioId } from '../graph/types';
import type { LayerMode, Selection } from '../graph/scenarios';

export type SectionId = 'sovereignty' | 'connectivity' | 'workloads' | 'services' | 'tenancy' | 'infrastructure' | 'oem' | 'ai' | 'security' | 'bcdr' | 'commercial';

interface UiState {
  siteFocus: string;
  setSiteFocus: (id: string) => void;
  scenario: ScenarioId;
  selection: Selection;
  layerOverrides: Partial<Record<LayerId, LayerMode>>;
  groupOverrides: Record<string, LayerMode>;
  setGroupMode: (id: string, mode: LayerMode | undefined) => void;
  openSections: SectionId[];
  leftOpen: boolean;
  inspectorOpen: boolean;
  outline: boolean;
  summaryOpen: boolean;
  setScenario: (s: ScenarioId) => void;
  select: (s: Selection) => void;
  setLayerMode: (layer: LayerId, mode: LayerMode | undefined) => void;
  toggleSection: (id: SectionId) => void;
  openSection: (id: SectionId) => void;
  setOpenSections: (ids: SectionId[]) => void;
  setLeftOpen: (open: boolean) => void;
  setInspectorOpen: (open: boolean) => void;
  setOutline: (on: boolean) => void;
  setSummaryOpen: (on: boolean) => void;
}

const LEFT_KEY = 'spcd-ui-left';
const initialLeftOpen = () => {
  try {
    const saved = localStorage.getItem(LEFT_KEY);
    if (saved !== null) return saved === '1';
  } catch {
    /* storage unavailable */
  }
  return typeof window === 'undefined' || window.innerWidth >= 1100;
};

export const useUi = create<UiState>((set) => ({
  siteFocus: '',
  setSiteFocus: (siteFocus) => set({ siteFocus, selection: null }),
  scenario: 'overview',
  selection: null,
  layerOverrides: {},
  groupOverrides: {},
  setGroupMode: (id, mode) => set((s) => {
    const groupOverrides = { ...s.groupOverrides };
    if (mode) groupOverrides[id] = mode; else delete groupOverrides[id];
    return { groupOverrides };
  }),
  openSections: ['sovereignty', 'connectivity'],
  leftOpen: initialLeftOpen(),
  inspectorOpen: true,
  outline: false,
  summaryOpen: false,
  setScenario: (scenario) => set({ scenario }),
  select: (selection) => set((s) => ({ selection, inspectorOpen: selection ? true : s.inspectorOpen })),
  setLayerMode: (layer, mode) =>
    set((s) => {
      const next = { ...s.layerOverrides };
      if (mode) next[layer] = mode;
      else delete next[layer];
      return { layerOverrides: next };
    }),
  toggleSection: (id) => set((s) => ({ openSections: s.openSections.includes(id) ? s.openSections.filter((x) => x !== id) : [...s.openSections, id] })),
  openSection: (id) => set((s) => ({ openSections: s.openSections.includes(id) ? s.openSections : [...s.openSections, id], leftOpen: true })),
  setOpenSections: (openSections) => set({ openSections }),
  setLeftOpen: (leftOpen) => {
    try {
      localStorage.setItem(LEFT_KEY, leftOpen ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
    set({ leftOpen });
  },
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setOutline: (outline) => set({ outline }),
  setSummaryOpen: (summaryOpen) => set({ summaryOpen }),
}));
