import { useState } from 'react';
import { useArchitecture } from '../../state/useArchitecture';
import { useDesign } from '../../state/designStore';
import { useUi } from '../../state/uiStore';
import { SCENARIOS } from '../../graph/scenarios';
import { countByLevel } from '../../domain/validation';
import { sampleDesign, sanitizeDesign } from '../../domain/design';
import { iconUrl } from '../icons';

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
  const { design: d, calc: c, issues } = useArchitecture();
  const scenario = useUi((s) => s.scenario);
  const setScenario = useUi((s) => s.setScenario);
  const leftOpen = useUi((s) => s.leftOpen);
  const setLeftOpen = useUi((s) => s.setLeftOpen);
  const setSummaryOpen = useUi((s) => s.setSummaryOpen);
  const set = useDesign((s) => s.set);
  const replace = useDesign((s) => s.replace);
  const reset = useDesign((s) => s.reset);
  const [findingsOpen, setFindingsOpen] = useState(false);
  const counts = countByLevel(issues);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const raw = JSON.parse(await file.text());
      replace(sanitizeDesign(raw?.design ?? raw));
    } catch {
      alert('That file is not a valid design export.');
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-row">
        <button type="button" className="icon-btn" aria-label={leftOpen ? 'Collapse design panel' : 'Expand design panel'} aria-expanded={leftOpen} onClick={() => setLeftOpen(!leftOpen)} data-testid="toggle-left">☰</button>
        <div className="brand">
          <img src={iconUrl('azure-local.svg')} alt="" width={28} height={28} />
          <div>
            <h1>Microsoft Sovereign Private Cloud Designer</h1>
            <small data-testid="project-name">{d.project}</small>
          </div>
        </div>
        <div className="segmented mode" role="radiogroup" aria-label="Operating mode">
          {(['Connected', 'Disconnected'] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={d.mode === m} className={d.mode === m ? 'on' : ''} data-testid={`mode-${m}`} onClick={() => set('mode', m)}>{m}</button>
          ))}
        </div>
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
          <button type="button" className="btn" onClick={() => replace(sampleDesign)} data-testid="load-sample">Sample</button>
          <button type="button" className="btn primary" onClick={() => setSummaryOpen(true)} data-testid="open-summary">Summary</button>
          <button type="button" className="btn" onClick={() => exportDesign({ version: '12', design: d, sizing: c, findings: issues })} data-testid="export">Export</button>
          <label className="btn file">Import<input type="file" accept="application/json,.json" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <button type="button" className="btn" onClick={() => { if (confirm('Reset the design?')) reset(); }} data-testid="reset">Reset</button>
        </div>
      </div>
      <div className="kpi-row" data-testid="kpi-strip">
        <Kpi id="nodes" label="Primary nodes" value={c.nodes} />
        <Kpi id="racks" label="Racks" value={c.racks} />
        {d.dr && <Kpi id="dr" label="Recovery nodes" value={c.drNodes} />}
        {d.mode === 'Disconnected' && <Kpi id="mgmt" label="Mgmt nodes" value={c.mgmt} />}
        {d.ai.length > 0 && <Kpi id="gpu" label="GPUs" value={c.gpuCount ?? 'TBD'} />}
        <Kpi id="cores" label="Billed cores" value={c.totalCores.toLocaleString('en-US')} />
        <Kpi id="tco" label={`${d.term}-yr TCO`} value={dollars(c.tco)} />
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
