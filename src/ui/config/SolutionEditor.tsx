import { useId, useMemo, useState } from 'react';
import { clusterSettingsSchema, initial, solutionSchema, type Cluster, type Design, type Solution } from '../../domain/design';
import { calculate } from '../../domain/sizing';
import { toSolution } from '../../domain/solution';
import { findings } from '../../domain/validation';
import { useDesign } from '../../state/designStore';
import { SECTIONS, SectionAccordion, type SectionDef } from './sections';
import { ClusterAi, ClusterRecovery, ClusterWorkloads, clusterLabel } from './SiteSections';
import { ConfigScopeProvider, SiteScopeProvider, type ConfigScope, type SiteScope } from './scope';

const uid = () => crypto.randomUUID();
const SITE_SECTIONS: SectionDef[] = SECTIONS.map((s) => s.id === 'workloads' ? { ...s, body: ClusterWorkloads } : s.id === 'ai' ? { ...s, body: ClusterAi } : s.id === 'bcdr' ? { ...s, body: ClusterRecovery } : s);
const settingKeys = new Set(Object.keys(clusterSettingsSchema.shape));

/** A new site or cluster inherits the selected cluster's settings but never its workloads or recovery. */
const emptyCluster = (from: Cluster, name: string): Cluster => ({
  id: uid(), name, settings: structuredClone(from.settings),
  vms: [{ id: uid(), name: 'Virtual machines', count: 0, vcpu: initial.vcpu, ram: initial.ram, disk: initial.disk, growth: initial.growth, ratio: initial.ratio }],
  kubernetes: [], aiWorkloads: [],
});

export function SolutionEditor({ value, onChange, focusedCluster }: { value?: Solution; onChange?: (solution: Solution) => void; focusedCluster?: string }) {
  const design = useDesign((s) => s.design);
  const patch = useDesign((s) => s.patch);
  const solution = value ?? toSolution(design);
  const clusters = solution.sites.flatMap((s) => s.clusters);
  const [selected, setSelected] = useState(focusedCluster ?? clusters[0].id);
  const [error, setError] = useState('');
  const ids = { site: useId(), cluster: useId(), siteName: useId(), siteRole: useId(), clusterName: useId() };
  const cluster = clusters.find((c) => c.id === selected) ?? clusters[0];
  const site = solution.sites.find((s) => s.clusters.some((c) => c.id === cluster.id))!;
  const root = useMemo<Design>(() => ({ ...design, solution }), [design, solution]);
  const calc = useMemo(() => calculate(root), [root]);
  const issues = useMemo(() => findings(root, calc), [root, calc]);
  const prefix = `[${site.id} / ${cluster.id}] `;
  const siteIssues = issues.filter((f) => f.text.startsWith(prefix) || f.text.startsWith(`${cluster.id} →`) || f.text.includes(`→ ${cluster.id}:`));
  const allocation = calc.allocations!.find((a) => a.clusterId === cluster.id)!;

  const commit: SiteScope['commit'] = (update) => {
    const draft = structuredClone(solution);
    update(draft, draft.sites.flatMap((s) => s.clusters).find((c) => c.id === cluster.id)!);
    const parsed = solutionSchema.safeParse(draft);
    if (!parsed.success) { setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')); return false; }
    setError('');
    if (onChange) onChange(parsed.data); else patch({ solution: parsed.data });
    return true;
  };
  const scope: ConfigScope = {
    design: { ...initial, ...cluster.settings, project: design.project },
    set: (key, val) => { if (settingKeys.has(key)) commit((_, c) => { Object.assign(c.settings, { [key]: val }); }); },
    patch: (changes) => commit((_, c) => { Object.assign(c.settings, Object.fromEntries(Object.entries(changes).filter(([key]) => settingKeys.has(key)))); }),
    calc: allocation.calc,
  };
  const editSite = (update: (target: Solution['sites'][number]) => void) => commit((draft) => { update(draft.sites.find((s) => s.id === site.id)!); });
  const addSite = () => {
    const created = emptyCluster(cluster, 'Cluster 1');
    if (commit((draft) => { draft.sites.push({ id: uid(), name: `Site ${draft.sites.length + 1}`, role: 'Active', clusters: [created] }); })) setSelected(created.id);
  };
  const removeSite = () => {
    if (!confirm(`Remove ${site.name}, its workloads, and any recovery allocation that uses it?`)) return;
    const remaining = solution.sites.find((s) => s.id !== site.id)!.clusters[0].id;
    const removed = new Set(site.clusters.map((c) => c.id));
    if (commit((draft) => { draft.sites = draft.sites.filter((s) => s.id !== site.id); draft.recovery = draft.recovery.filter((r) => !removed.has(r.sourceCluster) && !removed.has(r.targetCluster)); })) setSelected(remaining);
  };
  const addCluster = () => {
    const created = emptyCluster(cluster, `Cluster ${site.clusters.length + 1}`);
    if (commit((draft) => { draft.sites.find((s) => s.id === site.id)!.clusters.push(created); })) setSelected(created.id);
  };
  const removeCluster = () => {
    if (!confirm(`Remove ${cluster.name}, its workloads, and any recovery allocation that uses it?`)) return;
    const remaining = site.clusters.find((c) => c.id !== cluster.id)!.id;
    if (commit((draft) => {
      const target = draft.sites.find((s) => s.id === site.id)!;
      target.clusters = target.clusters.filter((c) => c.id !== cluster.id);
      draft.recovery = draft.recovery.filter((r) => r.sourceCluster !== cluster.id && r.targetCluster !== cluster.id);
    })) setSelected(remaining);
  };

  return (
    <div className="solution-editor" data-testid="solution-editor">
      {error && <p role="alert" className="import-error">{error}</p>}
      {focusedCluster
        ? <p className="note">Editing <strong>{clusterLabel(solution, cluster.id)}</strong>.</p>
        : <>
          <div className="field site-select">
            <label htmlFor={ids.site}>Site being edited</label>
            <select id={ids.site} data-testid="site-select" value={site.id} onChange={(e) => { setSelected(solution.sites.find((s) => s.id === e.target.value)!.clusters[0].id); setError(''); }}>
              {solution.sites.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
            <small className="hint">Every section below applies to this site only.</small>
          </div>
          {site.clusters.length > 1 && <div className="field">
            <label htmlFor={ids.cluster}>Cluster at this site</label>
            <select id={ids.cluster} value={cluster.id} onChange={(e) => { setSelected(e.target.value); setError(''); }}>{site.clusters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>}
          <details className="site-management">
            <summary>Manage sites</summary>
            <div className="site-management-body">
              <div className="field"><label htmlFor={ids.siteName}>Site name</label><input id={ids.siteName} type="text" value={site.name} onChange={(e) => editSite((s) => { s.name = e.target.value || ' '; })} /></div>
              <div className="field">
                <label htmlFor={ids.siteRole}>Site role</label>
                <select id={ids.siteRole} value={site.role} onChange={(e) => editSite((s) => { s.role = e.target.value as typeof site.role; })}>{(['Active', 'Recovery', 'Mixed'] as const).map((role) => <option key={role}>{role}</option>)}</select>
                <small className="hint">The role labels the site in the diagram and summary. Capacity comes from its workloads and BCDR allocations.</small>
              </div>
              <div className="site-actions">
                <button type="button" className="btn sm" onClick={addSite}>Add site</button>
                {solution.sites.length > 1 && <button type="button" className="btn sm" onClick={removeSite}>Remove this site</button>}
              </div>
              <p className="note">A new site copies this site's sovereignty, connectivity, infrastructure and commercial settings. It starts with no workloads and no recovery allocation.</p>
              <details className="advanced">
                <summary>Advanced: clusters at this site</summary>
                <p className="note">A site normally has one cluster. Add another only when a site needs separately sized clusters, for example different hardware or operating modes.</p>
                <div className="field"><label htmlFor={ids.clusterName}>Cluster name</label><input id={ids.clusterName} type="text" value={cluster.name} onChange={(e) => commit((_, c) => { c.name = e.target.value || ' '; })} /></div>
                <div className="site-actions">
                  <button type="button" className="btn sm" onClick={addCluster}>Add cluster</button>
                  {site.clusters.length > 1 && <button type="button" className="btn sm" onClick={removeCluster}>Remove this cluster</button>}
                </div>
              </details>
            </div>
          </details>
        </>}
      <SiteScopeProvider value={{ solution, site, cluster, commit }}>
        <ConfigScopeProvider value={scope}>
          <SectionAccordion sections={SITE_SECTIONS} issues={siteIssues} />
        </ConfigScopeProvider>
      </SiteScopeProvider>
    </div>
  );
}
