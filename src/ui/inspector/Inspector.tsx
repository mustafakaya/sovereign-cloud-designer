import { OEMS, REPLICATIONS, DR_STRATEGIES, TENANCIES, TOPOLOGIES } from '../../domain/design';
import { benchmarks, modelByName, modelsIn } from '../../domain/catalog/models';
import { gpuOptions, gpuSupport } from '../../domain/catalog/gpus';
import { qualifyOEM } from '../../domain/catalog/oem';
import { CONNECTIVITY_IDS, NO_REGION, TRANSPORTS, connectivityById, regions } from '../../domain/catalog/connectivity';
import { serviceByLabel, statusIn } from '../../domain/catalog/services';
import type { FindingScope } from '../../domain/validation';
import { useDesign } from '../../state/designStore';
import { useUi } from '../../state/uiStore';
import { useArchitecture } from '../../state/useArchitecture';
import { FLOW_META, type ArchEdge, type ArchNode } from '../../graph/types';
import { NumField, SelectField, TextField, Toggle } from '../config/fields';
import { FieldLabel } from '../config/FieldHelp';
import { SupportPill } from '../canvas/nodes';
import { GlyphIcon } from '../canvas/Glyph';
import { iconUrl } from '../icons';
import { componentAbout } from './componentAbout';
import { SolutionEditor } from '../config/SolutionEditor';
import { useImport } from '../../state/importStore';
import { assessRequirements } from '../../domain/requirements/compliance';

const KIND_SCOPE: Record<string, FindingScope[]> = {
  'conn-region': ['connectivity'], 'conn-transport': ['connectivity'], 'conn-proxy': ['connectivity'], 'conn-firewall': ['connectivity'], 'conn-gateway': ['connectivity'], 'connectivity-layer': ['connectivity'],
  'compute-nodes': ['infrastructure', 'oem'], gpu: ['ai'], 'ai-model': ['ai'], 'ai-runtime': ['ai', 'services'], 'ai-stage': ['ai'], 'ai-group': ['ai'], 'ai-layer': ['ai'],
  'tenancy-stage': ['tenancy'], tenants: ['tenancy'], 'tenancy-layer': ['tenancy'], 'dr-nodes': ['dr'], 'dr-platform': ['dr'], 'dr-capacity': ['dr'], site: ['dr', 'sovereignty'],
  'azure-service': ['services', 'security'], 'local-service': ['services', 'security'], 'control-plane': ['connectivity', 'sovereignty'], 'local-control-plane': ['connectivity', 'sovereignty'], 'management-hosting': ['connectivity'], k8s: ['services'], vms: ['services'],
  'platform-instance': ['infrastructure'], 'mgmt-nodes': ['connectivity'], 'storage-pool': ['infrastructure'], san: ['infrastructure'], switch: ['infrastructure'], rack: ['infrastructure'], cluster: ['infrastructure'], physical: ['infrastructure', 'oem'],
};

function Section({ title, children, testid }: { title: string; children: React.ReactNode; testid?: string }) {
  return (
    <section className="insp-sec" data-testid={testid}>
      <h4>{title}</h4>
      {children}
    </section>
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="bar" title={`${value.toFixed(0)}%`}>
      <span className="bar-label">{label}</span>
      <span className="bar-track"><span className={`bar-fill ${value > 90 ? 'hot' : ''}`} style={{ width: `${v}%` }} /></span>
      <span className="bar-val">{value.toFixed(0)}%</span>
    </div>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([k, v]) => (
        <div className="fact" key={k}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

function NodeConfig({ node }: { node: ArchNode }) {
  const { design: d, calc: c } = useArchitecture();
  const q = qualifyOEM(d.oem, d.sku, d.catalogId);
  const spec = modelByName(d.model);
  const bench = benchmarks[d.model];
  if (d.solution) {
    const allocation = c.allocations?.find((a) => a.clusterId === node.meta?.clusterId);
    if (!allocation) return <Section title="Site configuration"><p className="note">Select a cluster or workload component to inspect its sizing and edit its configuration.</p></Section>;
    const result = allocation.calc;
    return <>
      <Section title="Sizing" testid="insp-sizing"><Facts rows={[
        ['Cluster profile', allocation.clusterId], ['Physical core demand', result.cpu.toFixed(1)], ['Memory demand', `${result.memory.toFixed(1)} GB`],
        ['Storage', `${result.storage.toFixed(1)} TB usable / ${result.rawNeeded.toFixed(1)} TB raw`],
        ['Workload nodes / clusters', `${result.nodes} / ${result.clusters}`], ['Node distribution', result.clusterDistribution?.join(' + ')],
        ['Management nodes', result.mgmt], ['Dedicated GPU nodes', result.gpuCapacityUnknown ? 'Unknown (known subtotal: ' + result.gpuNodes + ')' : result.gpuNodes],
      ]} /><p className="note">{result.note}</p></Section>
      <Section title="Site / cluster configuration"><SolutionEditor key={allocation.clusterId} focusedCluster={allocation.clusterId} /></Section>
    </>;
  }
  switch (node.kind) {
    case 'compute-nodes':
    case 'physical':
    case 'cluster':
    case 'rack':
    case 'dr-nodes':
    case 'dr-platform':
    case 'dr-capacity':
      return (
        <>
          <Section title="Configuration" testid="insp-config">
            <SelectField k="oem" label="OEM" options={OEMS} />
            <TextField k="sku" label="Server model / SKU" />
            <TextField k="catalogId" label="Catalog solution ID" />
            {d.topology === 'Hyperconverged' && <Toggle k="externalStorage" label="External storage attached" />}
            <div className="grid2">
              <NumField k="cores" label="Physical cores" />
              <NumField k="nodeRam" label="Memory" unit="GB" />
              <NumField k="nodeRaw" label="Raw storage" unit="TB" />
            </div>
            <p className={`note qual ${q.status.toLowerCase()}`}>{q.message}</p>
            {d.ai.length > 0 && <Facts rows={[['GPU configuration', c.gpuCount === null ? `${d.gpu} · quantity unverified` : `${d.gpu} × ${c.gpuCount} in ${c.gpuNodes} node(s) (${d.gpuPerNode}/node)`]]} />}
          </Section>
          <Section title="Sizing" testid="insp-sizing">
            <Facts rows={[
              ['Primary nodes', c.nodes], ['Recovery nodes', c.drNodes], ['Racks', c.racks],
              ['Node drivers', `CPU ${c.cpuNodes} · memory ${c.memNodes} · storage ${c.storageNodes}`],
              ['Raw storage required', `${c.rawNeeded.toFixed(1)} TB`],
            ]} />
            <Bar label="CPU" value={c.utilization.cpu} />
            <Bar label="Memory" value={c.utilization.memory} />
            <Bar label="Storage" value={c.utilization.storage} />
          </Section>
        </>
      );
    case 'vms':
      return (
        <>
          <Section title="Configuration" testid="insp-config">
            <div className="grid2">
              <NumField k="vm" label="VMs" /><NumField k="vcpu" label="vCPU / VM" /><NumField k="ram" label="RAM / VM" unit="GB" /><NumField k="disk" label="Disk / VM" unit="GB" />
            </div>
          </Section>
          <Section title="Sizing" testid="insp-sizing">
            <Facts rows={[['Physical cores needed', c.cpu.toFixed(0)], ['Memory', `${c.memory.toFixed(0)} GB`], ['Storage demand', `${c.storage.toFixed(1)} TB`]]} />
          </Section>
        </>
      );
    case 'k8s': {
      const total = d.vm * d.vcpu + d.k8sCpu;
      return (
        <>
          <Section title="Configuration" testid="insp-config">
            <Toggle k="k8s" label="Include Kubernetes" />
            <div className="grid2"><NumField k="k8sCpu" label="Kubernetes vCPU" /><NumField k="k8sRam" label="Kubernetes RAM" unit="GB" /></div>
            <Facts rows={[['Worker nodes', 'Not modeled'], ['Persistent storage', 'Not modeled'], ['GPU requirement', d.ai.length ? 'See the AI & GPU section' : 'None selected']]} />
          </Section>
          <Section title="Sizing" testid="insp-sizing">
            <Facts rows={[['Share of vCPU demand', total ? `${((d.k8sCpu / total) * 100).toFixed(0)}%` : '0%'], ['Hosted on', `${c.nodes} primary node(s)`]]} />
          </Section>
        </>
      );
    }
    case 'ai-model':
    case 'ai-runtime':
    case 'ai-stage':
    case 'ai-layer':
    case 'ai-group': {
      const isModel = node.id === 'ai.model';
      return (
        <>
          {isModel && spec && (
            <Section title="Model" testid="insp-config">
              <SelectField k="modelCategory" label="Category" options={['SLM', 'LLM', 'Reasoning']} onChange={(v) => useDesign.getState().patch({ modelCategory: v as never, model: modelsIn(v as never)[0].name })} />
              <div className="field">
                <FieldLabel k="model" label="Model" htmlFor="insp-model" />
                <select id="insp-model" value={d.model} onChange={(e) => useDesign.getState().set('model', e.target.value)}>
                  {modelsIn(spec.category === 'LLM' || spec.category === 'Reasoning' ? spec.category : 'SLM').map((m) => <option key={m.name}>{m.name}</option>)}
                </select>
              </div>
              <Facts rows={[['Family / category', spec.category], ['Parameters', spec.params], ['Runtime', spec.runtime], ['GPU memory', spec.gpuMemoryGb ? `${spec.gpuMemoryGb} GB (A10)` : 'Unknown'], ['Availability', spec.availability]]} />
            </Section>
          )}
          {(isModel || node.kind === 'ai-runtime') && (
            <Section title="Inference demand" testid="insp-sizing">
              <div className="grid2"><NumField k="concurrent" label="Peak concurrency" /><NumField k="outputTokens" label="Output tokens" /><NumField k="latency" label="Target seconds" /><NumField k="gpuHeadroom" label="Headroom" unit="%" /></div>
              <Facts rows={[
                ['Required throughput', `${c.requiredTps.toFixed(0)} tokens/s`],
                ['Benchmark per GPU', c.benchmarkTps ? `${c.benchmarkTps} tokens/s` : 'Unavailable'],
                ['Assumptions', bench ? 'Published A10 throughput at the nearest concurrency bracket; single-GPU replicas.' : 'No benchmark loaded for this model/GPU.'],
              ]} />
            </Section>
          )}
        </>
      );
    }
    case 'gpu':
      return (
        <>
          <Section title="GPU configuration" testid="insp-config">
            <SelectField k="gpu" label="GPU" options={gpuOptions} />
            <div className="grid2"><NumField k="gpuPerNode" label="GPUs / node" /><NumField k="gpuReserve" label="Spare replicas" /><NumField k="gpuHeadroom" label="Headroom" unit="%" /><NumField k="gpuManual" label="GPU count override" hint="0 = use the benchmark estimate" /></div>
          </Section>
          <Section title="Sizing" testid="insp-sizing">
            <Facts rows={[['GPU count', c.gpuCount ?? 'Unverified'], ['Benchmark estimate', c.estimate ?? 'Unavailable'], ['GPU-equipped nodes', c.gpuNodes], ['Status', c.status]]} />
            <p className="note">{c.note}</p>
            <p className="note">{gpuSupport.has(d.gpu) ? 'Listed in the published Azure Local GPU assignment table; confirm exact hardware.' : 'Not in the published Azure Local GPU assignment table; support is unknown.'}</p>
          </Section>
        </>
      );
    case 'tenancy-stage':
    case 'tenants':
    case 'tenancy-layer':
      return (
        <Section title="Configuration" testid="insp-config">
          <SelectField k="tenancy" label="Tenant isolation" options={TENANCIES} />
          <NumField k="tenantCount" label="Tenants" />
          <p className="note">Operator, private zone, capacity pool and slice reuse the single {d.mode === 'Connected' ? 'Azure' : 'local'} management plane; no second control plane is introduced.</p>
        </Section>
      );
    case 'azure-service':
    case 'local-service': {
      const svc = serviceByLabel(String(node.meta?.service ?? node.label));
      return (
        <Section title="Service" testid="insp-config">
          <Facts rows={[['Placement', node.kind === 'azure-service' ? 'Azure region' : 'Customer datacenter'], ['Connected', svc ? <SupportPill status={svc.connected} /> : 'Unknown'], ['Disconnected', svc ? <SupportPill status={svc.disconnected} /> : 'Unknown'], ['Selected mode', svc ? <SupportPill status={statusIn(svc, d.mode)} /> : 'Unknown']]} />
          {svc?.note && <p className="note">{svc.note}</p>}
        </Section>
      );
    }
    case 'control-plane':
    case 'local-control-plane':
    case 'management-hosting':
    case 'mgmt-nodes':
      return (
        <Section title="Configuration" testid="insp-config">
          <p className="note">{d.mode === 'Connected' ? 'Azure-hosted management plane.' : 'The local control plane runs on a dedicated management cluster inside the sovereign datacenter, separate from workload nodes.'}</p>
          {d.mode === 'Disconnected' && <NumField k="managementNodes" label="Management nodes" hint="0 = reference minimum (3)" />}
        </Section>
      );
    case 'conn-region':
    case 'conn-transport':
    case 'conn-proxy':
    case 'conn-firewall':
    case 'conn-gateway':
    case 'connectivity-layer': {
      const opt = connectivityById(d.connectivity);
      return (
        <Section title="Connectivity" testid="insp-config">
          <div className="field">
            <FieldLabel k="region" label="Azure region" htmlFor="insp-region" />
            <select id="insp-region" value={d.region} data-testid="field-region" onChange={(e) => useDesign.getState().set('region', e.target.value)}>
              <option value={NO_REGION}>{NO_REGION}</option>
              {regions.map((r) => <option key={r.name} value={r.name}>{r.name} · {r.cloud}{r.preview ? ' (preview)' : ''}</option>)}
            </select>
          </div>
          <SelectField k="connectivity" label="Outbound connectivity" options={CONNECTIVITY_IDS} />
          {opt.privatePath && <SelectField k="privateTransport" label="Private connection" options={TRANSPORTS} />}
          <Facts rows={[['Firewall allow list', opt.allowList], ['Enterprise proxy', opt.privatePath ? 'Azure Firewall explicit proxy' : opt.proxy ? 'Yes' : 'No'], ['Arc gateway', opt.arcGateway ? 'Yes' : 'No']]} />
          <p className="note">{opt.summary}</p>
        </Section>
      );
    }
    case 'platform-instance':
    case 'platform-layer':
      return (
        <>
          <Section title="Configuration" testid="insp-config">
            <SelectField k="topology" label="Topology" options={TOPOLOGIES} />
            {d.topology === 'Hyperconverged' && <Toggle k="externalStorage" label="External storage attached" />}
          </Section>
          <Section title="Sizing" testid="insp-sizing"><Facts rows={[['Clusters', c.clusters], ['Nodes', c.nodes], ['Racks', c.racks]]} /></Section>
        </>
      );
    case 'storage-pool':
    case 'san':
      if (node.kind === 'san' && d.topology === 'Hyperconverged' && d.externalStorage) {
        return (
          <Section title="External storage" testid="insp-sizing">
            <p className="note">Supplemental SAN attachment. Array capacity, price and workload allocation must be sized separately. Workload node sizing still assumes local storage; this toggle does not move demand to the SAN.</p>
          </Section>
        );
      }
      return (
        <Section title="Sizing" testid="insp-sizing">
          <div className="grid2"><NumField k="nodeRaw" label="Raw / node" unit="TB" /><NumField k="storageEfficiency" label="Efficiency" unit="%" /></div>
          <Facts rows={[['Raw capacity required', `${c.rawNeeded.toFixed(1)} TB`], ['Usable demand', `${c.storage.toFixed(1)} TB`], ['Storage nodes needed', c.storageNodes]]} />
        </Section>
      );
    default:
      return node.meta ? <Section title="Details" testid="insp-config"><Facts rows={Object.entries(node.meta).map(([k, v]) => [k, String(v)])} /></Section> : null;
  }
}

function EdgeInspector({ edge }: { edge: ArchEdge }) {
  const { graph, design: d, calc: c } = useArchitecture();
  const select = useUi((s) => s.select);
  const name = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  return (
    <>
      <Section title="Relationship" testid="insp-config">
        <Facts rows={[['Flow', FLOW_META[edge.flow].label], ['From', <button type="button" className="link" onClick={() => select({ type: 'node', id: edge.source })}>{name(edge.source)}</button>], ['To', <button type="button" className="link" onClick={() => select({ type: 'node', id: edge.target })}>{name(edge.target)}</button>]]} />
        <p className="note">{edge.explanation}</p>
      </Section>
      {edge.flow === 'replication' && edge.target === 'site.secondary' && (
        <Section title="DR connection" testid="insp-sizing">
          <SelectField k="replication" label="Replication method" options={REPLICATIONS} />
          <SelectField k="drStrategy" label="Recovery capacity" options={DR_STRATEGIES} />
          <div className="grid2"><NumField k="rpo" label="RPO" unit="min" /><NumField k="rto" label="RTO" unit="min" /><NumField k="bandwidth" label="Bandwidth" unit="Gbps" /></div>
          <Facts rows={[['Recovery dependencies', 'Secondary Azure Local platform, recovery nodes, WAN bandwidth, matching topology pattern'], ['Recovery nodes', `${c.drNodes} (${d.drStrategy})`]]} />
        </Section>
      )}
      {edge.flow === 'inference' && !d.solution && (
        <Section title="Inference demand" testid="insp-sizing"><div className="grid2"><NumField k="concurrent" label="Peak concurrency" /><NumField k="outputTokens" label="Output tokens" /></div></Section>
      )}
    </>
  );
}

export function Inspector() {
  const { graph, selection, design: d, issues, recommendations } = useArchitecture();
  const select = useUi((s) => s.select);
  const setInspectorOpen = useUi((s) => s.setInspectorOpen);
  const patch = useDesign((s) => s.patch);
  const requirements = useImport((s) => s.requirements);
  const evidence = useImport((s) => s.evidence);
  if (!selection) return null;

  const closeBtn = <button type="button" className="icon-btn" aria-label="Close inspector" onClick={() => { setInspectorOpen(false); select(null); }} data-testid="inspector-close">✕</button>;

  if (selection.type === 'flow') {
    const flow = graph.flows.find((f) => f.id === selection.id)!;
    return (
      <aside className="inspector" aria-label="Inspector" data-testid="inspector">
        <header><div><span className="eyebrow">Flow</span><h3>{flow.label}</h3></div>{closeBtn}</header>
        <p className="note">{flow.description}</p>
        <Section title="Relationships">
          <ul className="deps">
            {graph.edges.filter((e) => e.flow === flow.id).map((e) => (
              <li key={e.id}><button type="button" className="link" onClick={() => select({ type: 'edge', id: e.id })}>{graph.nodes.find((n) => n.id === e.source)?.label} → {graph.nodes.find((n) => n.id === e.target)?.label}{e.label ? ` · ${e.label}` : ''}</button></li>
            ))}
          </ul>
        </Section>
      </aside>
    );
  }

  if (selection.type === 'edge') {
    const edge = graph.edges.find((e) => e.id === selection.id)!;
    return (
      <aside className="inspector" aria-label="Inspector" data-testid="inspector">
        <header><div><span className="eyebrow">Relationship</span><h3>{edge.label ?? FLOW_META[edge.flow].label}</h3></div>{closeBtn}</header>
        <EdgeInspector edge={edge} />
      </aside>
    );
  }

  const node = graph.nodes.find((n) => n.id === selection.id)!;
  const about = componentAbout(node);
  const up = graph.edges.filter((e) => e.target === node.id);
  const down = graph.edges.filter((e) => e.source === node.id);
  const scopes = KIND_SCOPE[node.kind] ?? [];
  const related = issues.filter((f) => scopes.includes(f.scope));
  const recs = recommendations.filter((r) => scopes.includes(r.scope));
  const siblings = graph.nodes.filter((n) => n.parentId === node.parentId && n.id !== node.id && n.render !== 'group' && n.render !== 'frame').slice(0, 8);
  const children = graph.nodes.filter((n) => n.parentId === node.id);
  const name = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;

  return (
    <aside className="inspector" aria-label="Inspector" data-testid="inspector" data-selected={node.id}>
      <header>
        <div className="insp-title">
          {node.icon ? <img src={iconUrl(node.icon)} alt="" width={28} height={28} /> : node.glyph ? <GlyphIcon name={node.glyph} size={24} /> : null}
          <div>
            <span className="eyebrow">{node.layer}</span>
            <h3 data-testid="inspector-title">{node.label}{node.count != null ? ` × ${node.count}` : ''}</h3>
          </div>
        </div>
        {closeBtn}
      </header>
      {node.sublabel && <p className="note">{node.sublabel}</p>}

      {about && <Section title="About" testid="insp-about"><p className="note">{about}</p></Section>}

      <NodeConfig node={node} />
      {d.solution && <Section title="Originating requirements and assumptions">
        <p className="note">This component exists because of the approved {String(node.meta?.clusterId ?? 'site')} configuration. Counts use the shared sizing engine. Configuration values are planning inputs, not product certification.</p>
        <ul>{requirements.filter((r) => node.requirementIds?.includes(r.id)).map((r) => <li key={r.id}><strong>{r.id}</strong>: {r.requirement}<br />{assessRequirements([r], d, evidence)[0].status}<br />{r.sources.map((s) => s.locator).join('; ')}</li>)}</ul>
      </Section>}

      <Section title="Supportability" testid="insp-support">
        {node.support ? <p><SupportPill status={node.support} /> {node.supportNote}</p> : <p className="note">No product-specific supportability claim is made for this component.</p>}
        {related.length > 0 && (
          <ul className="findings">
            {related.map((f, i) => <li key={i} className={f.level.toLowerCase()}><strong>{f.level}</strong> {f.text}</li>)}
          </ul>
        )}
      </Section>

      <Section title="Dependencies" testid="insp-deps">
        {up.length + down.length + children.length === 0 && <p className="note">No relationships.</p>}
        {up.length > 0 && <><h5>Depends on / receives from</h5><ul className="deps">{up.map((e) => <li key={e.id}><button type="button" className="link" onClick={() => select({ type: 'node', id: e.source })}>{name(e.source)}</button> <span className="muted">{e.label}</span></li>)}</ul></>}
        {down.length > 0 && <><h5>Feeds / supports</h5><ul className="deps">{down.map((e) => <li key={e.id}><button type="button" className="link" onClick={() => select({ type: 'node', id: e.target })}>{name(e.target)}</button> <span className="muted">{e.label}</span></li>)}</ul></>}
        {children.length > 0 && <><h5>Contains</h5><ul className="deps">{children.filter((n) => n.render !== 'frame').map((n) => <li key={n.id}><button type="button" className="link" onClick={() => select({ type: 'node', id: n.id })}>{n.label}</button></li>)}</ul></>}
      </Section>

      {recs.length > 0 && (
        <Section title="Recommendations" testid="insp-recs">
          {recs.map((r) => (
            <div className="rec" key={r.id}><span>💡 {r.text}</span>{r.action && <button type="button" className="btn sm" onClick={() => patch(r.action!.patch)}>{r.action.label}</button>}</div>
          ))}
        </Section>
      )}

      {siblings.length > 0 && (
        <Section title="Related" testid="insp-related">
          <div className="chips">{siblings.map((n) => <button type="button" key={n.id} className="chip-btn" onClick={() => select({ type: 'node', id: n.id })}>{n.label}</button>)}</div>
        </Section>
      )}
      <p className="muted tiny">Mode: {d.mode} · Topology: {d.topology}</p>
    </aside>
  );
}
