import { createContext, useContext } from 'react';
import type { Calc } from '../../domain/sizing';
import type { Cluster, Design, Solution } from '../../domain/design';
import { useDesign } from '../../state/designStore';

/** What the familiar configuration fields read and write. Outside a scope they use the single-site design. */
export interface ConfigScope {
  design: Design;
  set: <K extends keyof Design>(key: K, value: Design[K]) => void;
  patch: (patch: Partial<Design>) => void;
  calc: Calc;
}

/** The site and cluster being edited in multi-site mode. */
export interface SiteScope {
  solution: Solution;
  site: Solution['sites'][number];
  cluster: Cluster;
  commit: (update: (draft: Solution, cluster: Cluster) => void) => boolean;
}

const ConfigContext = createContext<ConfigScope | null>(null);
const SiteContext = createContext<SiteScope | null>(null);
export const ConfigScopeProvider = ConfigContext.Provider;
export const SiteScopeProvider = SiteContext.Provider;
export const useConfigScope = () => useContext(ConfigContext);

export function useSiteScope(): SiteScope {
  const scope = useContext(SiteContext);
  if (!scope) throw new Error('Site configuration requires a selected site.');
  return scope;
}

export function useConfig(): Pick<ConfigScope, 'design' | 'set' | 'patch'> {
  const scope = useContext(ConfigContext);
  const design = useDesign((s) => s.design);
  const set = useDesign((s) => s.set);
  const patch = useDesign((s) => s.patch);
  return scope ?? { design, set, patch };
}
