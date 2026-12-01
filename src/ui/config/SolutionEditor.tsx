import { useState } from 'react';
import { aiGroupSchema, clusterSettingsSchema, initial, legacyDesignSchema, solutionSchema, type Solution } from '../../domain/design';
import { toSolution } from '../../domain/solution';
import { useDesign } from '../../state/designStore';
import { modelByName } from '../../domain/catalog/models';

const uid = () => crypto.randomUUID();
const sections: { title: string; keys: string[] }[] = [
  { title: 'Sovereignty', keys: ['dataResidency', 'operatorSovereignty', 'airGap', 'keyControl'] },
  { title: 'Connectivity', keys: ['mode', 'region', 'connectivity', 'privateTransport', 'managementNodes'] },
  { title: 'Services', keys: ['services'] },
  { title: 'Multi-tenancy', keys: ['tenancy', 'tenantCount'] },
  { title: 'Infrastructure', keys: ['topology', 'externalStorage', 'cores', 'nodeRam', 'nodeRaw', 'util', 'headroom', 'failureReserve', 'storageEfficiency', 'nodesPerRack', 'rackLatency', 'rackNic'] },
  { title: 'OEM', keys: ['oem', 'sku', 'catalogId'] },
  { title: 'Security', keys: [] },
  { title: 'Commercial model', keys: ['pricePath', 'pricingMode', 'licenseRate', 'hardwarePerNode', 'gpuPerUnit', 'supportAnnual', 'serviceAnnual', 'energyAnnual', 'term', 'ahub', 'discount'] },
];

export function SolutionEditor({ value, onChange, focusedCluster }: { value?: Solution; onChange?: (solution: Solution) => void; focusedCluster?: string }) {
  const design = useDesign((s) => s.design);
  const patch = useDesign((s) => s.patch);
  const solution = value ?? toSolution(design);
  const [selected, setSelected] = useState(focusedCluster ?? solution.sites[0].clusters[0].id);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Record<string, string>>({});
  const cluster = solution.sites.flatMap((s) => s.clusters).find((c) => c.id === selected) ?? solution.sites[0].clusters[0];
  const site = solution.sites.find((s) => s.clusters.some((c) => c.id === cluster.id))!;
  const commit = (update: (draft: Solution) => void) => {
    const draft = structuredClone(solution);
    update(draft);
    const parsed = solutionSchema.safeParse(draft);
    if (!parsed.success) { setError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')); return; }
    setError(''); onChange ? onChange(parsed.data) : patch({ solution: parsed.data });
  };
  const fields = (object: object, update: (key: string, value: unknown, draft: Solution) => void, keys = Object.keys(object), scope = '') => keys.map((key) => {
    const current = Reflect.get(object, key) as unknown;
    const schema = Reflect.get(legacyDesignSchema.shape, key) as { options?: readonly string[] } | undefined;
    const options = schema?.options;
    const fieldId = `${scope}/${key}`;
    const change = (next: unknown) => commit((draft) => update(key, next, draft));
    if (typeof current === 'boolean') return <label key={key} className="check"><input type="checkbox" checked={current} onChange={(e) => change(e.target.checked)} />{key}</label>;
    if (options) return <label key={key}>{key}<select value={String(current)} onChange={(e) => change(e.target.value)}>{options.map((v) => <option key={v}>{v}</option>)}</select></label>;
    return <label key={key}>{key}
      <input value={pending[fieldId] ?? (Array.isArray(current) ? current.join(', ') : current === null ? '' : String(current ?? ''))}
        onChange={(e) => setPending({ ...pending, [fieldId]: e.target.value })}
        onBlur={(e) => {
          const text = e.target.value;
          if (typeof current === 'number' && (!text.trim() || !Number.isFinite(Number(text)))) { setError(`${key}: enter a finite number.`); return; }
          change(Array.isArray(current) ? text.split(',').map((s) => s.trim()).filter(Boolean) : current === null ? text.trim() ? Number(text) : null : typeof current === 'number' ? Number(text) : text);
          setPending((s) => { const next = { ...s }; delete next[fieldId]; return next; });
        }} />
    </label>;
  });
  const get = (draft: Solution) => draft.sites.flatMap((s) => s.clusters).find((c) => c.id === cluster.id)!;
  return <div className="solution-editor">
    {error && <p role="alert" className="import-error">{error}</p>}
    <label>Site / cluster<select aria-label="Site / cluster" value={cluster.id} onChange={(e) => { setSelected(e.target.value); setPending({}); }}>{solution.sites.flatMap((s) => s.clusters.map((c) => <option key={c.id} value={c.id}>{s.name} / {c.name}</option>))}</select></label>
    <div className="import-actions">
      <button className="btn sm" onClick={() => commit((draft) => { const id = uid(); draft.sites.push({ id, name: `Site ${draft.sites.length + 1}`, role: 'Active', clusters: [{ ...structuredClone(cluster), id: uid(), name: 'New cluster', vms: [], kubernetes: [], aiWorkloads: [] }] }); })}>Add site</button>
      <button className="btn sm" onClick={() => commit((draft) => { draft.sites.find((s) => s.id === site.id)!.clusters.push({ ...structuredClone(cluster), id: uid(), name: 'New cluster', vms: [], kubernetes: [], aiWorkloads: [] }); })}>Add cluster</button>
      {solution.sites.length > 1 && <button className="btn sm" onClick={() => commit((draft) => { const ids = new Set(draft.sites.find((s) => s.id === site.id)!.clusters.map((c) => c.id)); draft.sites = draft.sites.filter((s) => s.id !== site.id); draft.recovery = draft.recovery.filter((r) => !ids.has(r.sourceCluster) && !ids.has(r.targetCluster)); })}>Remove site</button>}
      {site.clusters.length > 1 && <button className="btn sm" onClick={() => commit((draft) => { draft.sites.find((s) => s.id === site.id)!.clusters = draft.sites.find((s) => s.id === site.id)!.clusters.filter((c) => c.id !== cluster.id); draft.recovery = draft.recovery.filter((r) => r.sourceCluster !== cluster.id && r.targetCluster !== cluster.id); })}>Remove cluster</button>}
    </div>
    <label>Site name<input value={site.name} onChange={(e) => commit((draft) => { draft.sites.find((s) => s.id === site.id)!.name = e.target.value; })} /></label>
    <label>Site role<select value={site.role} onChange={(e) => commit((draft) => { draft.sites.find((s) => s.id === site.id)!.role = e.target.value as typeof site.role; })}>{['Active', 'Recovery', 'Mixed'].map((role) => <option key={role}>{role}</option>)}</select></label>
    <label>Cluster name<input value={cluster.name} onChange={(e) => commit((draft) => { get(draft).name = e.target.value; })} /></label>
    <details open><summary>Workloads</summary>
      <p className="note">VM disks and Kubernetes persistent storage use GB. Each workload is assigned to this cluster exactly once. Values are planning inputs, not verified support.</p>
      {cluster.vms.map((w) => <fieldset key={w.id}><legend>{w.name}</legend><div className="import-grid">{fields(w, (key, val, draft) => Object.assign(get(draft).vms.find((x) => x.id === w.id)!, { [key]: val }), Object.keys(w).filter((k) => k !== 'id'), w.id)}</div><button className="btn sm" onClick={() => commit((draft) => { get(draft).vms = get(draft).vms.filter((v) => v.id !== w.id); })}>Remove VM group</button></fieldset>)}
      <button className="btn sm" onClick={() => commit((draft) => { get(draft).vms.push({ id: uid(), name: 'VM group', count: 0, vcpu: 4, ram: 16, disk: 200, growth: 20, ratio: 4 }); })}>Add VM group</button>
      {cluster.kubernetes.map((w) => <fieldset key={w.id}><legend>{w.name}</legend><div className="import-grid">{fields(w, (key, val, draft) => Object.assign(get(draft).kubernetes.find((x) => x.id === w.id)!, { [key]: val }), Object.keys(w).filter((k) => k !== 'id'), w.id)}</div><button className="btn sm" onClick={() => commit((draft) => { get(draft).kubernetes = get(draft).kubernetes.filter((v) => v.id !== w.id); })}>Remove Kubernetes group</button></fieldset>)}
      <button className="btn sm" onClick={() => commit((draft) => { get(draft).kubernetes.push({ id: uid(), name: 'Kubernetes group', cpu: 0, ram: 0, storage: 0, growth: 20, ratio: 1 }); })}>Add Kubernetes group</button>
    </details>
    {sections.map((section) => <details key={section.title}><summary>{section.title}</summary>
      {section.title === 'Connectivity' && cluster.settings.mode === 'Disconnected' && <p className="note">Management capacity is dedicated per cluster profile. Entering 0 uses the three-node reference minimum, not a validated product minimum. Validate hosting and any shared-management arrangement with engineering.</p>}
      {section.title === 'Security' && <p className="note">Security service selections are in Services. Product availability and exact configuration require validation.</p>}
      <div className="import-grid">{fields(cluster.settings, (key, val, draft) => Object.assign(get(draft).settings, { [key]: val }), section.keys, cluster.id)}</div>
      {section.title === 'OEM' && <p className="note">Live OEM validation unavailable. Exact configuration remains unverified without reviewed evidence.</p>}
    </details>)}
    <details><summary>AI &amp; GPU</summary>
      <p className="note">Independent dedicated GPU pools. Scenario names are comma-separated; unknown benchmarks never produce a GPU quantity.</p>
      {cluster.aiWorkloads.map((w) => <fieldset key={w.id}><legend>{w.name}</legend><p className="note">Published model memory reference: {w.gpu === 'NVIDIA A10' ? modelByName(w.model)?.gpuMemoryGb ?? 'Unknown' : 'Unknown for selected GPU'} GB per serving replica. KV cache, runtime overhead, placement and performance require benchmark validation.</p><div className="import-grid">{fields(w, (key, val, draft) => Object.assign(get(draft).aiWorkloads.find((x) => x.id === w.id)!, { [key]: val }), Object.keys(w).filter((k) => k !== 'id'), w.id)}</div><button className="btn sm" onClick={() => commit((draft) => { get(draft).aiWorkloads = get(draft).aiWorkloads.filter((v) => v.id !== w.id); })}>Remove AI group</button></fieldset>)}
      <button className="btn sm" onClick={() => commit((draft) => { get(draft).aiWorkloads.push(aiGroupSchema.parse({ ...initial, id: uid(), name: 'AI serving', ai: ['Enterprise assistant'] })); })}>Add AI group</button>
    </details>
    <details><summary>BCDR</summary><p className="note">Recovery demand is added to target cluster capacity before node rounding. AI recovery must be explicitly placed as a separate AI group. RPO/RTO and replication are unvalidated targets.</p>
      {solution.recovery.map((r) => <fieldset key={r.id}><legend>Recovery allocation</legend><div className="import-grid">{fields(r, (key, val, draft) => Object.assign(draft.recovery.find((x) => x.id === r.id)!, { [key]: val }), Object.keys(r).filter((k) => k !== 'id'), r.id)}</div><button className="btn sm" onClick={() => commit((draft) => { draft.recovery = draft.recovery.filter((x) => x.id !== r.id); })}>Remove recovery allocation</button></fieldset>)}
      <p className="note">Cluster IDs: {solution.sites.flatMap((s) => s.clusters.map((c) => `${c.name} = ${c.id}`)).join('; ')}</p>
      <button className="btn sm" disabled={solution.sites.flatMap((s) => s.clusters).length < 2} onClick={() => commit((draft) => { const other = draft.sites.flatMap((s) => s.clusters).find((c) => c.id !== cluster.id)!; draft.recovery.push({ id: uid(), sourceCluster: cluster.id, targetCluster: other.id, capacityPercent: 100, rpo: 60, rto: 240, bandwidth: 10, replication: 'Asynchronous' }); })}>Add recovery allocation</button>
    </details>
  </div>;
}
