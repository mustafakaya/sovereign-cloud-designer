import { useState } from 'react';
import { useArchitecture } from '../../state/useArchitecture';
import { useDesign } from '../../state/designStore';
import { useUi } from '../../state/uiStore';
import { SCENARIOS } from '../../graph/scenarios';
import { countByLevel } from '../../domain/validation';
import { sampleDesign, sanitizeDesign, designSchema } from '../../domain/design';
import { useImport } from '../../state/importStore';
import { requirementsSchema, evidenceSchema } from '../../domain/requirements/contracts';
import { documentSchema } from '../../documents/contracts';
import { iconUrl } from '../icons';
import { analyzeDocuments } from '../../domain/requirements/analyze';
import { architectureResponseSchema, validateArchitectureProposal } from '../../ai/architecture';
import { proposalPackage } from '../../exports/proposal';
import { download } from '../../exports/solution';
import { RFP_IMPORT_ENABLED } from '../../features';

const SHORT: Record<string, string> = { overview: 'Overview', ai: 'AI', tenancy: 'Tenancy', infrastructure: 'Infra', security: 'Security', dr: 'DR' };
const dollars = (n: number | null) => n === null ? 'Quote required' : '$' + Math.round(n).toLocaleString('en-US');

export function exportDesign(payload: unknown) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.href = url;
  a.download = 'sovereign-cloud-design.json';
  a.click();
  URL.revokeObjectURL(url);
}

function Kpi({ label, value, id }: { label: string; value: React.ReactNode; id: string }) {
  return (
    <div className="kpi" data-testid={`kpi-${id}`}>
      <span className="kpi-v">{value}</span>
      <span className="kpi-l">{label}</span>
    </div>
  );
}

export function TopBar() {
  const { design: d, calc: c, issues, graph, view, layout } = useArchitecture();
  const scenario = useUi((s) => s.scenario);
  const setScenario = useUi((s) => s.setScenario);
  const leftOpen = useUi((s) => s.leftOpen);
  const setLeftOpen = useUi((s) => s.setLeftOpen);
  const setSummaryOpen = useUi((s) => s.setSummaryOpen);
  const set = useDesign((s) => s.set);
  const replace = useDesign((s) => s.replace);
  const reset = useDesign((s) => s.reset);
  const beginImport = useDesign((s) => s.beginImport);
  const transient = useDesign((s) => s.transient);
  const leaveImport = useDesign((s) => s.leaveImport);
  const setImportOpen = useImport((s) => s.setOpen);
  const proposal = useImport((s) => s.proposal);
  const proposalVisible = useImport((s) => s.proposalVisible);
  const [findingsOpen, setFindingsOpen] = useState(false);
  const [exportingVisio, setExportingVisio] = useState(false);
  const counts = countByLevel(issues);

  const onExportVisio = async () => {
    setExportingVisio(true);
    try {
      const { diagramVisio } = await import('../../exports/visio');
      const bytes = await diagramVisio({ graph, view, layout, project: d.project });
      download(Uint8Array.from(bytes).buffer, 'application/vnd.ms-visio.drawing', 'sovereign-cloud-architecture.vsdx');
    } catch (error) {
      alert(`Visio export failed. ${error instanceof Error ? error.message : 'Please try again.'}`);
    } finally {
      setExportingVisio(false);
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      if (file.size > 25 * 1024 ** 2) throw new Error('JSON reopening is limited to 25 MiB. Re-import the original documents in smaller sets; do not split a solution JSON file.');
      const raw = JSON.parse(await file.text());
      if (!RFP_IMPORT_ENABLED && (raw?.kind === 'architecture-proposal' || (raw?.requirements && !raw?.design)))
        throw new Error('The RFI/RFP workspace is currently disabled. Regular design JSON imports remain available.');
      if (raw?.kind === 'architecture-proposal') {
        const documents = documentSchema.array().max(20).parse(raw.documents);
        const result = architectureResponseSchema.parse({ proposal: raw.proposal, warnings: raw.warnings, model: raw.model, generatedAt: raw.generatedAt });
        validateArchitectureProposal(result.proposal, documents);
        const requirements = analyzeDocuments(documents);
        if (transient) leaveImport();
        useImport.getState().load(documents, requirements);
        useImport.getState().setProposal(result);
        useImport.getState().setProposalVisible(true);
        setImportOpen(false);
        return;
      }
      const proposal = raw?.memoryOnly || raw?.design?.solution || raw?.solution ? designSchema.parse(raw?.design ?? raw) : null;
      const review = raw?.requirements ? {
        requirements: requirementsSchema.parse(raw.requirements),
        documents: documentSchema.array().max(20).parse(raw.documents),
        evidence: evidenceSchema.array().parse(raw.evidence ?? []),
      } : null;
      if (review) {
        if (transient && !proposal) leaveImport();
        useImport.getState().load(review.documents, review.requirements);
        for (const evidence of review.evidence) useImport.getState().addEvidence({ ...evidence, reviewed: false });
        if (RFP_IMPORT_ENABLED) setImportOpen(true);
      } else useImport.getState().clear();
      if (proposal) {
        beginImport(proposal);
        return;
      }
      if (!review) replace(sanitizeDesign(raw?.design ?? raw));
    } catch (error) {
      alert(`That file is not a valid design export. ${error instanceof Error ? error.message : ''}`);
    }
  };

  if (RFP_IMPORT_ENABLED && proposalVisible && proposal) return <header className="topbar">
    <div className="topbar-row">
      <div className="brand"><img src={iconUrl('azure-local.svg')} alt="" width={28} height={28} /><div><h1>Architecture proposal</h1><small data-testid="project-name">{proposal.proposal.project.name}</small></div></div>
      <span className="import-badge">Memory only / AI-generated / Not sized</span><div className="spacer" />
      <div className="actions">
        <button className="btn" onClick={() => setImportOpen(true)}>Import RFI/RFP</button>
        <button className="btn" onClick={() => useImport.getState().setProposalVisible(false)}>Return to infrastructure sizing</button>
        <button className="btn" onClick={() => download(JSON.stringify(proposalPackage(proposal, useImport.getState().documents, useImport.getState().proposalReviewed), null, 2), 'application/json', 'architecture-proposal.json')}>Export proposal JSON</button>
        <label className="btn file">Import design<input type="file" accept="application/json,.json" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
      </div>
    </div>
  </header>;

  return (
    <header className="topbar">
      <div className="topbar-row">
        <button type="button" className="icon-btn" aria-label={leftOpen ? 'Collapse design panel' : 'Expand design panel'} aria-expanded={leftOpen} onClick={() => setLeftOpen(!leftOpen)} data-testid="toggle-left">☰</button>
        <div className="brand">
          <img src={iconUrl('azure-local.svg')} alt="" width={28} height={28} />
          <div>
            <h1>Sovereign Private Cloud Designer</h1>
            <small data-testid="project-name">{d.project}</small>
          </div>
        </div>
        {!d.solution && <div className="segmented mode" role="radiogroup" aria-label="Operating mode">
          {(['Connected', 'Disconnected'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={d.mode === m} className={d.mode === m ? 'on' : ''} data-testid={`mode-${m}`} onClick={() => set('mode', m)}>{m}</button>
          ))}
        </div>}
        {d.solution && <span className="import-badge">{d.solution.sites.length} sites · scoped operating modes</span>}
        <div className="spacer" />
        <nav className="scenarios" aria-label="Scenario" data-testid="scenario-selector">
          <span className="scenarios-label">Scenario</span>
          <div className="segmented" role="radiogroup" aria-label="Scenario">
            {SCENARIOS.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={scenario === s.id} className={scenario === s.id ? 'on' : ''} title={s.description} data-testid={`scenario-${s.id}`} onClick={() => setScenario(s.id)}>
                <span className="full">{s.label}</span>
                <span className="short" aria-hidden="true">{SHORT[s.id]}</span>
              </button>
            ))}
          </div>
        </nav>
        <div className="actions">
          {RFP_IMPORT_ENABLED && <button type="button" className="btn ai-entry" onClick={() => setImportOpen(true)}>Import RFI/RFP</button>}
          {RFP_IMPORT_ENABLED && proposal && <button className="btn" onClick={() => useImport.getState().setProposalVisible(true)}>View generated proposal</button>}
          {transient && <button className="btn" onClick={() => { if (confirm('Leave the unsaved imported workspace and restore your manual design?')) leaveImport(); }}>Unsaved import · Restore manual</button>}
          <button type="button" className="btn" onClick={() => replace(sampleDesign)} data-testid="load-sample">Sample</button>
          <button type="button" className="btn primary" onClick={() => setSummaryOpen(true)} data-testid="open-summary">Summary</button>
          <button type="button" className="btn" onClick={() => exportDesign({ version: d.solution ? '13' : '12', memoryOnly: transient, design: d, sizing: c, findings: issues })} data-testid="export">Export</button>
          <button type="button" className="btn" onClick={() => void onExportVisio()} disabled={exportingVisio} title="Export the current scenario and site scope as editable Visio shapes" data-testid="export-visio">{exportingVisio ? 'Exporting Visio...' : 'Export Visio'}</button>
          <label className="btn file">Import design<input type="file" accept="application/json,.json" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <button type="button" className="btn" onClick={() => { if (confirm('Reset the design?')) reset(); }} data-testid="reset">Reset</button>
        </div>
      </div>
      <div className="kpi-row" data-testid="kpi-strip">
        <Kpi id="nodes" label={d.solution ? 'Workload nodes (all sites)' : 'Primary nodes'} value={c.nodes} />
        <Kpi id="racks" label={d.solution ? 'Workload racks' : 'Racks'} value={c.racks} />
        {!d.solution && d.dr && <Kpi id="dr" label="Recovery nodes" value={c.drNodes} />}
        {(d.solution ? c.mgmt > 0 : d.mode === 'Disconnected') && <Kpi id="mgmt" label="Mgmt nodes" value={c.mgmt} />}
        {(d.solution ? d.solution.sites.some((s) => s.clusters.some((c) => c.aiWorkloads.length)) : d.ai.length > 0) && <Kpi id="gpu" label="GPUs" value={c.gpuCount ?? 'TBD'} />}
        <Kpi id="cores" label={c.gpuCapacityUnknown ? 'Known billed cores (incomplete)' : 'Billed cores'} value={c.totalCores.toLocaleString('en-US')} />
        <Kpi id="tco" label={d.solution ? 'TCO (configured terms)' : `${d.term}-yr TCO`} value={dollars(c.tco)} />
        <div className="spacer" />
        <div className="findings-wrap">
          <button type="button" className="btn findings-btn" aria-expanded={findingsOpen} aria-haspopup="dialog" onClick={() => setFindingsOpen(!findingsOpen)} data-testid="findings-button">
            <span className="count bad">{counts.Blocker}</span> blockers <span className="count warn">{counts.Review}</span> to review <span className="count info">{counts.Info}</span> info
          </button>
          {findingsOpen && (
            <div className="popover" role="dialog" aria-label="Validation findings" data-testid="findings-popover">
              <div className="popover-head"><strong>Validation findings</strong><button type="button" className="icon-btn" aria-label="Close findings" onClick={() => setFindingsOpen(false)}>✕</button></div>
              <ul className="findings">
                {issues.map((f, i) => <li key={i} className={f.level.toLowerCase()}><strong>{f.level}</strong> {f.text}</li>)}
                {!issues.length && <li className="info">No findings.</li>}
              </ul>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
