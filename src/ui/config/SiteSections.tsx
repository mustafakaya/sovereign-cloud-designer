import { useId } from 'react';
import { REPLICATIONS, aiGroupSchema, initial, type Cluster, type Design, type Solution } from '../../domain/design';
import { FieldLabel } from './FieldHelp';
import { NumInput, SelectInput, SwitchInput } from './fields';
import { AiSection, WorkloadAvailability } from './sections';
import { ConfigScopeProvider, useConfigScope, useSiteScope } from './scope';

const uid = () => crypto.randomUUID();
const whole = (v: number | null) => Math.round(v ?? 0);
const testid = (key: string, index: number) => index === 0 ? `field-${key}` : `field-${key}-${index + 1}`;

export function clusterLabel(solution: Solution, clusterId: string) {
  for (const site of solution.sites) {
    const cluster = site.clusters.find((c) => c.id === clusterId);
    if (cluster) return site.clusters.length > 1 ? `${site.name} / ${cluster.name}` : site.name;
  }
  return clusterId;
}

function Profile({ title, name, onName, onRemove, children }: { title: string; name: string; onName: (name: string) => void; onRemove?: () => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <fieldset className="profile">
      <legend>{title}</legend>
      <div className="field"><label htmlFor={id}>Profile name</label><input id={id} type="text" value={name} onChange={(e) => onName(e.target.value || ' ')} /></div>
      {children}
      {onRemove && <button type="button" className="btn sm" onClick={onRemove}>Remove this profile</button>}
    </fieldset>
  );
}

export function ClusterWorkloads() {
  const { site, cluster, commit } = useSiteScope();
  const [firstVm] = cluster.vms;
  const editVm = (id: string, patch: Partial<Cluster['vms'][number]>) => commit((_, c) => { Object.assign(c.vms.find((v) => v.id === id)!, patch); });
  const editK8s = (id: string, patch: Partial<Cluster['kubernetes'][number]>) => commit((_, c) => { Object.assign(c.kubernetes.find((g) => g.id === id)!, patch); });
  const addVm = () => commit((_, c) => {
    c.vms.push({ id: uid(), name: c.vms.length ? `VM profile ${c.vms.length + 1}` : 'Virtual machines', count: 0, vcpu: initial.vcpu, ram: initial.ram, disk: initial.disk, growth: firstVm?.growth ?? initial.growth, ratio: firstVm?.ratio ?? initial.ratio });
  });
  const addKubernetes = () => commit((_, c) => {
    c.kubernetes.push({ id: uid(), name: c.kubernetes.length ? `Kubernetes profile ${c.kubernetes.length + 1}` : 'Kubernetes', cpu: initial.k8sCpu, ram: initial.k8sRam, storage: 0, growth: firstVm?.growth ?? initial.growth, ratio: firstVm?.ratio ?? initial.ratio });
  });
  const manyVms = cluster.vms.length > 1;
  const manyK8s = cluster.kubernetes.length > 1;
  return (
    <>
      <p className="note">Workloads entered here are sized at <strong>{site.name}</strong> only. They are never copied to another site. To add recovery capacity elsewhere, use BCDR.</p>
      <WorkloadAvailability />
      {cluster.vms.map((vm, i) => {
        const fields = (
          <div className="grid2">
            <NumInput k="vm" label="VMs" value={vm.count} testid={testid('vm', i)} onValue={(v) => editVm(vm.id, { count: whole(v) })} />
            <NumInput k="vcpu" label="vCPU / VM" value={vm.vcpu} testid={testid('vcpu', i)} onValue={(v) => editVm(vm.id, { vcpu: whole(v) })} />
            <NumInput k="ram" label="RAM / VM" unit="GB" value={vm.ram} testid={testid('ram', i)} onValue={(v) => editVm(vm.id, { ram: v ?? 1 })} />
            <NumInput k="disk" label="Disk / VM" unit="GB" value={vm.disk} testid={testid('disk', i)} onValue={(v) => editVm(vm.id, { disk: v ?? 1 })} />
            <NumInput k="growth" label="Growth" unit="%" value={vm.growth} testid={testid('growth', i)} onValue={(v) => editVm(vm.id, { growth: v ?? 0 })} />
            <NumInput k="ratio" label="vCPU : core" value={vm.ratio} testid={testid('ratio', i)} onValue={(v) => editVm(vm.id, { ratio: v ?? 1 })} />
          </div>
        );
        return manyVms
          ? <Profile key={vm.id} title={`VM profile ${i + 1}`} name={vm.name} onName={(name) => editVm(vm.id, { name })} onRemove={() => commit((_, c) => { c.vms = c.vms.filter((v) => v.id !== vm.id); })}>{fields}</Profile>
          : <div key={vm.id}>{fields}</div>;
      })}
      {cluster.vms.length === 0
        ? <button type="button" className="btn sm" onClick={addVm}>Add virtual machines</button>
        : <details className="advanced">
          <summary>Advanced: different VM profiles</summary>
          <p className="note">Add a separate profile when VMs differ materially, for example database and application servers. CPU, memory and storage demand are summed across profiles.</p>
          <button type="button" className="btn sm" onClick={addVm}>Add another VM profile</button>
        </details>}
      <SwitchInput k="k8s" label="Include Kubernetes (AKS)" checked={cluster.kubernetes.length > 0} disabled={manyK8s} hint={manyK8s ? 'Remove the additional Kubernetes profiles first.' : undefined}
        onChecked={(on) => { if (on) addKubernetes(); else commit((_, c) => { c.kubernetes = []; }); }} />
      {cluster.kubernetes.map((group, i) => {
        const fields = (
          <div className="grid2">
            <NumInput k="k8sCpu" label="Kubernetes vCPU" value={group.cpu} testid={testid('k8sCpu', i)} onValue={(v) => editK8s(group.id, { cpu: v ?? 0 })} />
            <NumInput k="k8sRam" label="Kubernetes RAM" unit="GB" value={group.ram} testid={testid('k8sRam', i)} onValue={(v) => editK8s(group.id, { ram: v ?? 0 })} />
            <NumInput k="k8s" label="Persistent storage" unit="GB" range={[0, 100000, 1]} value={group.storage} testid={testid('k8sStorage', i)} onValue={(v) => editK8s(group.id, { storage: v ?? 0 })} />
            <NumInput k="growth" label="Growth" unit="%" value={group.growth} testid={testid('k8sGrowth', i)} onValue={(v) => editK8s(group.id, { growth: v ?? 0 })} />
            <NumInput k="ratio" label="vCPU : core" value={group.ratio} testid={testid('k8sRatio', i)} onValue={(v) => editK8s(group.id, { ratio: v ?? 1 })} />
          </div>
        );
        return manyK8s
          ? <Profile key={group.id} title={`Kubernetes profile ${i + 1}`} name={group.name} onName={(name) => editK8s(group.id, { name })} onRemove={() => commit((_, c) => { c.kubernetes = c.kubernetes.filter((g) => g.id !== group.id); })}>{fields}</Profile>
          : <div key={group.id}>{fields}</div>;
      })}
      {cluster.kubernetes.length > 0 && <details className="advanced">
        <summary>Advanced: different Kubernetes profiles</summary>
        <p className="note">Add a separate profile for an independent Kubernetes workload with its own demand.</p>
        <button type="button" className="btn sm" onClick={addKubernetes}>Add another Kubernetes profile</button>
      </details>}
    </>
  );
}

function AiGroup({ group, many }: { group: Cluster['aiWorkloads'][number]; many: boolean }) {
  const { commit } = useSiteScope();
  const parent = useConfigScope()!;
  const { id, name, ...fields } = group;
  const edit = (patch: Partial<Design>) => commit((_, c) => { Object.assign(c.aiWorkloads.find((g) => g.id === id)!, patch); });
  const plan = parent.calc.aiPlans?.find((p) => p.id === id)?.plan;
  const scope = {
    design: { ...parent.design, ...fields } as Design,
    set: <K extends keyof Design>(key: K, value: Design[K]) => edit({ [key]: value } as Partial<Design>),
    patch: edit,
    calc: plan ? { ...parent.calc, gpuCount: plan.count, gpuNodes: plan.gpuNodes, note: plan.note } : parent.calc,
  };
  const nameId = useId();
  return (
    <ConfigScopeProvider value={scope}>
      <fieldset className={many ? 'profile' : 'profile single'}>
        {many && <><legend>{name}</legend><div className="field"><label htmlFor={nameId}>Workload name</label><input id={nameId} type="text" value={name} onChange={(e) => commit((_, c) => { c.aiWorkloads.find((g) => g.id === id)!.name = e.target.value || ' '; })} /></div></>}
        <AiSection />
        <button type="button" className="btn sm" onClick={() => commit((_, c) => { c.aiWorkloads = c.aiWorkloads.filter((g) => g.id !== id); })}>Remove AI workload</button>
      </fieldset>
    </ConfigScopeProvider>
  );
}

export function ClusterAi() {
  const { site, cluster, commit } = useSiteScope();
  const add = () => commit((_, c) => { c.aiWorkloads.push(aiGroupSchema.parse({ ...initial, id: uid(), name: c.aiWorkloads.length ? `AI workload ${c.aiWorkloads.length + 1}` : 'AI workload' })); });
  return (
    <>
      <p className="note">AI workloads are sized as dedicated GPU servers at <strong>{site.name}</strong>. They are not copied to other sites, and recovery does not include them unless you add them at the recovery site.</p>
      {cluster.aiWorkloads.map((group) => <AiGroup key={group.id} group={group} many={cluster.aiWorkloads.length > 1} />)}
      {cluster.aiWorkloads.length === 0
        ? <button type="button" className="btn sm" onClick={add}>Add AI workload</button>
        : <details className="advanced">
          <summary>Advanced: another AI workload</summary>
          <p className="note">Each AI workload is sized separately with its own model, GPU and demand.</p>
          <button type="button" className="btn sm" onClick={add}>Add another AI workload</button>
        </details>}
    </>
  );
}

const reaches = (solution: Solution, from: string, to: string) => {
  const seen = new Set<string>();
  const pending = [from];
  while (pending.length) {
    const id = pending.pop()!;
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const link of solution.recovery) if (link.sourceCluster === id) pending.push(link.targetCluster);
  }
  return false;
};

function TargetSelect({ value, options, solution, onChange }: { value: string; options: string[]; solution: Solution; onChange: (id: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <FieldLabel k="dr" label="Recover to" htmlFor={id} />
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => <option key={option} value={option}>{clusterLabel(solution, option)}</option>)}
      </select>
    </div>
  );
}

export function ClusterRecovery() {
  const { solution, site, cluster, commit } = useSiteScope();
  const outgoing = solution.recovery.filter((r) => r.sourceCluster === cluster.id);
  const incoming = solution.recovery.filter((r) => r.targetCluster === cluster.id);
  const candidates = solution.sites.filter((s) => s.id !== site.id).flatMap((s) => s.clusters)
    .filter((c) => !outgoing.some((r) => r.targetCluster === c.id) && !reaches(solution, c.id, cluster.id)).map((c) => c.id);
  const edit = (id: string, patch: Partial<Solution['recovery'][number]>) => commit((draft) => { Object.assign(draft.recovery.find((r) => r.id === id)!, patch); });
  return (
    <>
      <p className="note">Recovery is configured per source site. It adds a percentage of <strong>{site.name}</strong>'s VM and Kubernetes demand to the recovery site, on top of that site's own workloads. Do not also enter the same workloads at the recovery site, or they would be counted twice. AI workloads are not copied; add them at the recovery site if needed.</p>
      {outgoing.map((r, i) => (
        <fieldset className="profile" key={r.id}>
          <legend>Recovery allocation {i + 1}</legend>
          <TargetSelect value={r.targetCluster} solution={solution} options={[r.targetCluster, ...candidates]} onChange={(targetCluster) => edit(r.id, { targetCluster })} />
          <NumInput k="drStrategy" label="Recovery capacity" unit="% of this site's demand" range={[0, 100, 1]} hint="100 = full capacity. The single-site warm-standby assumption is 35." value={r.capacityPercent} onValue={(v) => edit(r.id, { capacityPercent: v ?? 0 })} testid={testid('recoveryCapacity', i)} />
          <SelectInput k="replication" label="Replication" options={REPLICATIONS} value={r.replication} onValue={(replication) => edit(r.id, { replication: replication as typeof r.replication })} testid={testid('recoveryReplication', i)} />
          <div className="grid2">
            <NumInput k="rpo" label="RPO" unit="min" value={r.rpo} onValue={(v) => edit(r.id, { rpo: v ?? 0 })} testid={testid('recoveryRpo', i)} />
            <NumInput k="rto" label="RTO" unit="min" value={r.rto} onValue={(v) => edit(r.id, { rto: v ?? 0 })} testid={testid('recoveryRto', i)} />
            <NumInput k="bandwidth" label="Bandwidth" unit="Gbps" value={r.bandwidth} onValue={(v) => edit(r.id, { bandwidth: v ?? 0 })} testid={testid('recoveryBandwidth', i)} />
          </div>
          <button type="button" className="btn sm" onClick={() => commit((draft) => { draft.recovery = draft.recovery.filter((x) => x.id !== r.id); })}>Remove recovery allocation</button>
        </fieldset>
      ))}
      {incoming.map((r) => <p className="note" key={r.id}>This site hosts recovery capacity for <strong>{clusterLabel(solution, r.sourceCluster)}</strong> ({r.capacityPercent}% of its VM and Kubernetes demand). Change it from that site.</p>)}
      <button type="button" className="btn sm" disabled={!candidates.length} onClick={() => commit((draft) => { draft.recovery.push({ id: uid(), sourceCluster: cluster.id, targetCluster: candidates[0], capacityPercent: 100, rpo: initial.rpo, rto: initial.rto, bandwidth: initial.bandwidth, replication: initial.replication }); })}>Add recovery allocation</button>
      {!candidates.length && <small className="hint">{solution.sites.length < 2 ? 'Add a second site first (Manage sites, above).' : 'Every other site already receives recovery from this site, or would create a recovery loop.'}</small>}
    </>
  );
}
