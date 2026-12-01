import { Accordion, AccordionHeader, AccordionItem, AccordionPanel } from '@fluentui/react-components';
import { AI_SCENARIOS, MODEL_CATEGORIES, OEMS, PRICE_PATHS, REPLICATIONS, DR_STRATEGIES, TENANCIES, TOPOLOGIES, type Design } from '../../domain/design';
import { CONNECTIVITY_IDS, CONNECTIVITY_SOURCE, NO_REGION, REGION_SOURCE, TRANSPORTS, connectivityById, regionByName, regions } from '../../domain/catalog/connectivity';
import { catalog, statusIn, type Service } from '../../domain/catalog/services';
import { MODEL_CATALOG_URL, MODEL_SOURCE, modelByName, modelsIn } from '../../domain/catalog/models';
import { gpuOptions, gpuSupport } from '../../domain/catalog/gpus';
import { PRICING_CHECKED, PRICING_MODES, PRICING_SOURCE } from '../../domain/pricing';
import { OEM_CATALOG_URL, qualifyOEM } from '../../domain/catalog/oem';
import type { FindingScope } from '../../domain/validation';
import { useDesign } from '../../state/designStore';
import { useUi, type SectionId } from '../../state/uiStore';
import { useArchitecture } from '../../state/useArchitecture';
import { iconUrl } from '../icons';
import { NumField, Segmented, SelectField, TextField, Toggle } from './fields';
import { FieldHelp, FieldLabel } from './FieldHelp';
import { SupportPill } from '../canvas/nodes';
import { SolutionEditor } from './SolutionEditor';
import { toSolution } from '../../domain/solution';

const dollars = (n: number | null) => n === null ? 'Quote required' : '$' + Math.round(n).toLocaleString('en-US');

function Recs({ scope }: { scope: FindingScope }) {
  const { recommendations } = useArchitecture();
  const patch = useDesign((s) => s.patch);
  const list = recommendations.filter((r) => r.scope === scope);
  if (!list.length) return null;
  return (
    <div className="recs" data-testid={`recs-${scope}`}>
      {list.map((r) => (
        <div className="rec" key={r.id}>
          <span>💡 {r.text}</span>
          {r.action && <button type="button" className="btn sm" onClick={() => patch(r.action!.patch)}>{r.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

function ServiceList({ filter }: { filter: (s: Service) => boolean }) {
  const mode = useDesign((s) => s.design.mode);
  const selected = useDesign((s) => s.design.services);
  const set = useDesign((s) => s.set);
  const list = catalog.filter(filter);
  return (
    <ul className="svc-list">
      {list.map((s) => {
        const status = statusIn(s, mode);
        const on = selected.includes(s.label);
        const blocked = status === 'Not available' && !on;
        return (
          <li key={s.label} className={blocked ? 'blocked' : ''}>
            <label title={s.note}>
              <input type="checkbox" checked={on} disabled={blocked} data-testid={`svc-${s.label}`} onChange={(e) => set('services', e.target.checked ? [...selected, s.label] : selected.filter((x) => x !== s.label))} />
              <img src={iconUrl(s.icon)} alt="" width={18} height={18} />
              <span className="svc-name">{s.label}</span>
              <SupportPill status={status} compact />
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function SovereigntySection() {
  return (
    <>
      <TextField k="project" label="Project name" />
      <Toggle k="dataResidency" label="Data residency required" hint="Customer data and operations must stay within a defined jurisdiction." />
      <Toggle k="operatorSovereignty" label="Operator sovereignty" hint="Operated by a sovereign or customer-approved operator." />
      <Toggle k="airGap" label="Air-gapped operation" hint="No dependency on public cloud connectivity." />
      <Toggle k="keyControl" label="Customer-controlled keys" hint="Encryption keys remain under customer control." />
      <Recs scope="sovereignty" />
    </>
  );
}

function ConnectivitySection() {
  const mode = useDesign((s) => s.design.mode);
  const region = useDesign((s) => s.design.region);
  const connectivity = useDesign((s) => s.design.connectivity);
  const set = useDesign((s) => s.set);
  const option = connectivityById(connectivity);
  const selected = regionByName(region);
  return (
    <>
      <Segmented k="mode" label="Operating mode" options={['Connected', 'Disconnected']} />
      {mode === 'Disconnected' && (
        <>
          <p className="note">A local management plane replaces Azure-hosted management; at least 3 reference management nodes are modeled. No Azure region or outbound path is used.</p>
          <NumField k="managementNodes" label="Local management nodes" hint="0 = reference minimum (3)" />
        </>
      )}
      {mode === 'Connected' && (
        <>
          <div className="field">
            <FieldLabel k="region" label="Azure region" htmlFor="region-select" />
            <select id="region-select" value={region} data-testid="field-region" onChange={(e) => set('region', e.target.value)}>
              <option value={NO_REGION}>{NO_REGION}</option>
              {(['Azure public', 'Azure Government'] as const).map((cloud) => (
                <optgroup key={cloud} label={cloud}>
                  {regions.filter((r) => r.cloud === cloud).map((r) => <option key={r.name} value={r.name}>{r.name}{r.preview ? ' (preview)' : ''}</option>)}
                </optgroup>
              ))}
            </select>
            <small className="hint">{selected ? `${selected.cloud}. Regions support clusters deployed anywhere in the world.` : 'Where the Azure Local control-plane resources are created.'}</small>
          </div>
          <SelectField k="connectivity" label="Outbound connectivity" options={CONNECTIVITY_IDS} />
          <dl className="facts" data-testid="connectivity-facts">
            <dt>Firewall allow list</dt><dd>{option.allowList}</dd>
            <dt>Enterprise proxy</dt><dd>{option.privatePath ? 'Azure Firewall explicit proxy' : option.proxy ? 'Yes' : 'No'}</dd>
            <dt>Arc gateway</dt><dd>{option.arcGateway ? 'Yes' : 'No'}</dd>
          </dl>
          <p className="note">{option.summary}</p>
          {option.privatePath && <SelectField k="privateTransport" label="Private connection" options={TRANSPORTS} hint="Needs Azure Local 2608 or later, Azure Firewall Standard/Premium and an Arc gateway resource." />}
          <p className="note"><a href={REGION_SOURCE} target="_blank" rel="noreferrer">Supported regions ↗</a> · <a href={CONNECTIVITY_SOURCE} target="_blank" rel="noreferrer">Connectivity options ↗</a></p>
        </>
      )}
      <Recs scope="connectivity" />
    </>
  );
}

function WorkloadsSection() {
  const k8s = useDesign((s) => s.design.k8s);
  return (
    <>
      <div className="grid2">
        <NumField k="vm" label="VMs" />
        <NumField k="vcpu" label="vCPU / VM" />
        <NumField k="ram" label="RAM / VM" unit="GB" />
        <NumField k="disk" label="Disk / VM" unit="GB" />
        <NumField k="growth" label="Growth" unit="%" />
        <NumField k="ratio" label="vCPU : core" />
      </div>
      <Toggle k="k8s" label="Include Kubernetes" />
      {k8s && (
        <div className="grid2">
          <NumField k="k8sCpu" label="Kubernetes vCPU" />
          <NumField k="k8sRam" label="Kubernetes RAM" unit="GB" />
        </div>
      )}
    </>
  );
}

function ServicesSection() {
  const mode = useDesign((s) => s.design.mode);
  return (
    <>
      <p className="note">Availability shown for {mode} mode. Unavailable services are disabled; a previously selected one stays visible as a finding.</p>
      <ServiceList filter={(s) => s.category !== 'Security & governance'} />
      <Recs scope="services" />
    </>
  );
}

function TenancySection() {
  const tenancy = useDesign((s) => s.design.tenancy);
  return (
    <>
      <SelectField k="tenancy" label="Tenant isolation" options={TENANCIES} />
      {tenancy !== 'Single tenant' && <NumField k="tenantCount" label="Tenants" />}
      <Recs scope="tenancy" />
    </>
  );
}

function InfrastructureSection() {
  const topology = useDesign((s) => s.design.topology);
  return (
    <>
      <SelectField k="topology" label="Topology" options={TOPOLOGIES} />
      {topology === 'Hyperconverged' && <Toggle k="externalStorage" label="External storage attached" hint="Adds a separately sized SAN attachment to the diagram. Connected host pricing changes from L1 to L2; validate hardware eligibility." />}
      <div className="grid2">
        <NumField k="cores" label="Cores / node" />
        <NumField k="nodeRam" label="RAM / node" unit="GB" />
        <NumField k="nodeRaw" label="Raw storage / node" unit="TB" />
        <NumField k="util" label="Target utilization" unit="%" />
        <NumField k="headroom" label="Storage headroom" unit="%" />
        {topology !== 'Rack-aware cluster' && <NumField k="storageEfficiency" label="Storage efficiency" unit="%" />}
        <NumField k="failureReserve" label="Reserved failure nodes" />
        <NumField k="nodesPerRack" label="Nodes / rack" />
        {topology === 'Rack-aware cluster' && <NumField k="rackLatency" label="Rack RTT" unit="ms" />}
        {topology === 'Rack-aware cluster' && <NumField k="rackNic" label="Storage NIC" unit="Gbps" />}
      </div>
      <Recs scope="infrastructure" />
    </>
  );
}

function OemSection() {
  const oem = useDesign((s) => s.design.oem);
  const sku = useDesign((s) => s.design.sku);
  const catalogId = useDesign((s) => s.design.catalogId);
  const q = qualifyOEM(oem, sku, catalogId);
  return (
    <>
      <SelectField k="oem" label="OEM" options={OEMS} />
      <TextField k="sku" label="Exact server model / SKU" />
      <TextField k="catalogId" label="Azure Local catalog solution ID" />
      <p className={`note qual ${q.status.toLowerCase()}`} data-testid="oem-status"><strong>{q.status}.</strong> {q.message}</p>
      <a href={OEM_CATALOG_URL} target="_blank" rel="noreferrer">Open Azure Local catalog ↗</a>
    </>
  );
}

function AiSection() {
  const d = useDesign((s) => s.design);
  const set = useDesign((s) => s.set);
  const patch = useDesign((s) => s.patch);
  const { calc } = useArchitecture();
  const spec = modelByName(d.model);
  const primary = (['SLM', 'LLM', 'Reasoning'] as const).includes(d.modelCategory as never) ? d.modelCategory : 'SLM';
  const options = (cat: (typeof MODEL_CATEGORIES)[number]) => modelsIn(cat).map((m) => m.name);
  return (
    <>
      <fieldset className="checks">
        <legend>Scenarios <FieldHelp k="ai" label="AI scenarios" /></legend>
        {AI_SCENARIOS.map((s) => (
          <label key={s}>
            <input type="checkbox" checked={d.ai.includes(s)} data-testid={`ai-${s}`} onChange={(e) => set('ai', e.target.checked ? [...d.ai, s] : d.ai.filter((x) => x !== s))} />
            {s}
          </label>
        ))}
      </fieldset>
      {d.ai.length === 0 && <p className="note">Select a scenario to introduce only the relevant AI components, model serving and GPU hardware.</p>}
      {d.ai.length > 0 && (
        <>
          <SelectField k="modelCategory" label="Inference model category" options={['SLM', 'LLM', 'Reasoning']} onChange={(v) => patch({ modelCategory: v as Design['modelCategory'], model: options(v as never)[0] })} />
          <div className="field">
            <FieldLabel k="model" label="Inference model" htmlFor="model-select" />
            <select id="model-select" value={d.model} data-testid="field-model" onChange={(e) => set('model', e.target.value)}>
              {modelsIn(primary).map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
            </select>
          </div>
          {spec && (
            <dl className="facts" data-testid="model-facts">
              <dt>Best for</dt><dd>{spec.bestFor}</dd>
              <dt>Parameters</dt><dd>{spec.params}</dd>
              <dt>Runtime</dt><dd>{spec.runtime}</dd>
              <dt>GPU memory</dt><dd>{spec.gpuMemoryGb ? `${spec.gpuMemoryGb} GB (A10 reference)` : 'Unknown'}</dd>
              <dt>Availability</dt><dd>{spec.availability}</dd>
              <dt>Supportability</dt><dd><SupportPill status={spec.support} /></dd>
            </dl>
          )}
          {d.ai.some((s) => s === 'RAG' || s === 'Document intelligence') && <SelectField k="embeddingModel" label="Embedding model" options={options('Embeddings')} />}
          {d.ai.includes('Speech') && <SelectField k="speechModel" label="Speech model" options={options('Speech')} />}
          <SelectField k="guardrailModel" label="Guardrail model" options={['None', ...options('Guardrails')]} />
          <p className="note"><a href={MODEL_SOURCE} target="_blank" rel="noreferrer">Benchmark source ↗</a> · <a href={MODEL_CATALOG_URL} target="_blank" rel="noreferrer">Foundry Local catalog ↗</a></p>
          <SelectField k="gpu" label="GPU" options={gpuOptions} hint={gpuSupport.has(d.gpu) ? undefined : 'Not in the published Azure Local GPU table: support unknown.'} />
          <div className="grid2">
            <NumField k="gpuPerNode" label="GPUs / node" />
            <NumField k="concurrent" label="Peak concurrency" />
            <NumField k="outputTokens" label="Output tokens" />
            <NumField k="latency" label="Target seconds" />
            <NumField k="gpuHeadroom" label="GPU headroom" unit="%" />
            <NumField k="gpuReserve" label="Spare replicas" />
            <NumField k="gpuManual" label="GPU count override" hint="0 = use the benchmark estimate" />
          </div>
          <p className="note" data-testid="gpu-plan"><strong>{calc.gpuCount === null ? 'GPU quantity unverified.' : `${calc.gpuCount} GPU(s) · ${calc.gpuNodes} GPU node(s).`}</strong> {calc.note}</p>
        </>
      )}
      <Recs scope="ai" />
    </>
  );
}

function SecuritySection() {
  return (
    <>
      <p className="note">Security capabilities and their availability in the selected mode. Identity and policy services appear in the management plane.</p>
      <ServiceList filter={(s) => s.category === 'Security & governance'} />
      <Recs scope="security" />
    </>
  );
}

function BcdrSection() {
  const dr = useDesign((s) => s.design.dr);
  return (
    <>
      <Toggle k="dr" label="Secondary datacenter (DR)" />
      {dr && (
        <>
          <SelectField k="drStrategy" label="Recovery capacity" options={DR_STRATEGIES} />
          <SelectField k="replication" label="Replication" options={REPLICATIONS} />
          <div className="grid2">
            <NumField k="rpo" label="RPO" unit="min" />
            <NumField k="rto" label="RTO" unit="min" />
            <NumField k="bandwidth" label="Bandwidth" unit="Gbps" />
          </div>
        </>
      )}
      <Recs scope="dr" />
    </>
  );
}

function CommercialSection() {
  const mode = useDesign((s) => s.design.pricingMode);
  const term = useDesign((s) => s.design.term);
  const { calc } = useArchitecture();
  const pricing = calc.hostPricing;
  return (
    <>
      <dl className="facts" data-testid="host-pricing">
        <dt>Host tier</dt><dd>{pricing.tier ?? 'Confirm tier'}</dd>
        <dt>Deployment</dt><dd>{pricing.description}</dd>
        <dt>Host fee</dt><dd>{pricing.rate === null ? 'Quote required' : `$${pricing.rate.toFixed(2)} / physical core / month`}</dd>
        <dt>Rate source</dt><dd>{pricing.source}</dd>
      </dl>
      <SelectField k="pricePath" label="Purchase path" options={PRICE_PATHS} />
      {!pricing.manualRequired && <SelectField k="pricingMode" label="Host pricing basis" options={PRICING_MODES} />}
      {(pricing.manualRequired || mode === 'Manual quote') && (
        <NumField k="licenseRate" label="Quoted host fee" unit="USD / core / month" hint="Leave blank until quoted. Enter 0 only if your agreement explicitly waives this fee." />
      )}
      {pricing.manualRequired && <p className="note" data-testid="pricing-contact">Contact your account representative. Confirm the host tier, quoted rate and which physical cores are billed for this architecture.</p>}
      <Toggle k="ahub" label="Apply Azure Hybrid Benefit (L1)" disabled={!pricing.ahbEligible} hint="Only eligible cloud-connected hyperconverged deployments with no external storage (L1). Not available for L2 or L3. Confirm Windows Server Datacenter with active Software Assurance and licensing terms." />
      {pricing.source === 'OEM licence' && <p className="note">The OEM licence covers the L1 host fee; attaching external storage adds the published $10/core/month service fee. Negotiated OEM licence purchase costs must be entered separately in your cost assumptions.</p>}
      <p className="note"><a href={PRICING_SOURCE} target="_blank" rel="noreferrer">Azure Local pricing ↗</a> · USD rates checked {PRICING_CHECKED}. Tier updates with operating mode, topology and external storage, not the outbound proxy/VPN choice. Published rates are estimates, not agreement-specific quotes.</p>
      <p className="note">Steady-state host fees only: trial periods are not deducted. Hardware, network services and guest OS licensing are separate. AKS enabled by Azure Arc is included with Azure Local 2402 and later; the optional Windows Server guest subscription is listed at $23.30/core/month and is not included here.</p>
      <div className="grid2">
        <NumField k="discount" label="Discount" unit="%" />
        <NumField k="term" label="Term" unit="years" />
        <NumField k="hardwarePerNode" label="Server / node" unit="USD" />
        <NumField k="gpuPerUnit" label="GPU / unit" unit="USD" />
        <NumField k="supportAnnual" label="Support / year" unit="USD" />
        <NumField k="serviceAnnual" label="Services / year" unit="USD" />
        <NumField k="energyAnnual" label="Facilities / year" unit="USD" />
      </div>
      <dl className="facts" data-testid="cost-facts">
        <dt>Monthly host fee</dt><dd>{dollars(calc.monthlyBase)}</dd>
        <dt>Hardware</dt><dd>{dollars(calc.hardware)}</dd>
        <dt>Annual recurring</dt><dd>{dollars(calc.annual)}</dd>
        <dt>{term}-year TCO</dt><dd>{dollars(calc.tco)}</dd>
      </dl>
      {calc.tco === null && <p className="note">Known {term}-year costs excluding the unquoted host fee: {dollars(calc.knownTco)}. This is not a complete TCO.</p>}
      <Recs scope="commercial" />
    </>
  );
}

export const SECTIONS: { id: SectionId; title: string; scopes: FindingScope[]; body: () => React.ReactNode }[] = [
  { id: 'sovereignty', title: 'Sovereignty', scopes: ['sovereignty'], body: SovereigntySection },
  { id: 'connectivity', title: 'Connectivity', scopes: ['connectivity'], body: ConnectivitySection },
  { id: 'workloads', title: 'Workloads', scopes: [], body: WorkloadsSection },
  { id: 'services', title: 'Services', scopes: ['services'], body: ServicesSection },
  { id: 'tenancy', title: 'Multi-tenancy', scopes: ['tenancy'], body: TenancySection },
  { id: 'infrastructure', title: 'Infrastructure', scopes: ['infrastructure'], body: InfrastructureSection },
  { id: 'oem', title: 'OEM', scopes: ['oem'], body: OemSection },
  { id: 'ai', title: 'AI & GPU', scopes: ['ai'], body: AiSection },
  { id: 'security', title: 'Security', scopes: ['security'], body: SecuritySection },
  { id: 'bcdr', title: 'BCDR', scopes: ['dr'], body: BcdrSection },
  { id: 'commercial', title: 'Commercial model', scopes: ['commercial'], body: CommercialSection },
];

export function ConfigPanel() {
  const design = useDesign((s) => s.design);
  const patch = useDesign((s) => s.patch);
  const open = useUi((s) => s.openSections);
  const setOpen = useUi((s) => s.setOpenSections);
  const { issues } = useArchitecture();
  if (design.solution) return <div className="config" data-testid="config-panel"><TextField k="project" label="Project name" /><SolutionEditor /></div>;
  return (
    <div className="config" data-testid="config-panel">
      <button className="btn sm" onClick={() => patch({ solution: toSolution(design) })}>Enable multi-site / mixed workloads</button>
      <Accordion multiple collapsible openItems={open} onToggle={(_, d) => setOpen(d.openItems as SectionId[])}>
        {SECTIONS.map((s) => {
          const mine = issues.filter((f) => s.scopes.includes(f.scope));
          const blockers = mine.filter((f) => f.level === 'Blocker').length;
          const reviews = mine.filter((f) => f.level === 'Review').length;
          return (
            <AccordionItem value={s.id} key={s.id}>
              <AccordionHeader size="small" expandIconPosition="end" data-testid={`section-${s.id}`}>
                <span className="sec-title">{s.title}</span>
                {blockers > 0 && <span className="count bad" title={`${blockers} blocker(s)`}>{blockers}</span>}
                {reviews > 0 && <span className="count warn" title={`${reviews} item(s) to review`}>{reviews}</span>}
              </AccordionHeader>
              <AccordionPanel>
                <div className="sec-body"><s.body /></div>
              </AccordionPanel>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}
