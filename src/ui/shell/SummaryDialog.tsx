import { Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { useArchitecture } from '../../state/useArchitecture';
import { useUi } from '../../state/uiStore';
import { exportDesign } from './TopBar';
import { PRICING_SOURCE } from '../../domain/pricing';

const dollars = (n: number | null) => n === null ? 'Quote required' : '$' + Math.round(n).toLocaleString('en-US');

export function SummaryDialog() {
  const open = useUi((s) => s.summaryOpen);
  const setOpen = useUi((s) => s.setSummaryOpen);
  const { design: d, calc: c, issues, recommendations } = useArchitecture();
  return (
    <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
      <DialogSurface className="summary-surface" aria-label="Solution summary">
        <DialogBody>
          <DialogTitle>{d.project}</DialogTitle>
          <DialogContent>
            <div className="summary" data-testid="summary">
              <section>
                <h4>Architecture</h4>
                <p>{d.mode} operations{d.mode === 'Connected' ? ` · ${d.region === 'Not selected' ? 'Azure region not selected' : d.region} · ${d.connectivity}${d.connectivity === 'Private path' ? ` over ${d.privateTransport}` : ''}` : ''} · {d.topology}{d.topology === 'Hyperconverged' && d.externalStorage ? ' with external storage' : ''} · {d.tenancy}{d.dr ? ` · DR (${d.drStrategy}, ${d.replication})` : ''}{d.ai.length ? ` · AI: ${d.ai.join(', ')}` : ''}</p>
              </section>
              <section>
                <h4>Infrastructure sizing</h4>
                <ul>
                  <li>{c.nodes} primary node(s) in {c.clusters} cluster(s) across {c.racks} rack(s); {c.drNodes} recovery node(s); {c.mgmt} management node(s).</li>
                  <li>Demand: {c.cpu.toFixed(0)} physical cores · {c.memory.toFixed(0)} GB RAM · {c.storage.toFixed(1)} TB usable ({c.rawNeeded.toFixed(1)} TB raw).</li>
                  <li>Node drivers: CPU {c.cpuNodes}, memory {c.memNodes}, storage {c.storageNodes}.</li>
                </ul>
              </section>
              <section>
                <h4>GPU</h4>
                <p>{d.ai.length ? `${d.gpu}: ${c.gpuCount === null ? 'quantity not verified' : `${c.gpuCount} GPU(s) in ${c.gpuNodes} node(s)`}. Demand ${c.requiredTps.toFixed(0)} tokens/s. ${c.note}` : 'No AI scenarios selected.'}</p>
              </section>
              <section>
                <h4>Commercial estimate</h4>
                <p>Host tier: {c.hostPricing.tier ?? 'Requires confirmation'} · {c.hostPricing.description}. {c.hostPricing.source}{c.hostPricing.rate === null ? '. Contact your account representative.' : `: $${c.hostPricing.rate.toFixed(2)}/physical core/month.`}</p>
                <ul>
                  <li>Monthly host fee: {dollars(c.monthlyBase)} · Hardware: {dollars(c.hardware)} · Annual recurring: {dollars(c.annual)}</li>
                  <li>{d.term}-year TCO: <strong>{dollars(c.tco)}</strong> (assumption-based; not a quote)</li>
                </ul>
                {c.tco === null && <p>Known costs excluding the unquoted host fee: {dollars(c.knownTco)}. This is not a complete TCO.</p>}
                <p><a href={PRICING_SOURCE} target="_blank" rel="noreferrer">Azure Local pricing</a>. Steady-state estimate; trials, guest OS subscriptions and network service charges are not automatically included.</p>
              </section>
              <section>
                <h4>Findings</h4>
                <ul className="findings">{issues.map((f, i) => <li key={i} className={f.level.toLowerCase()}><strong>{f.level}</strong> {f.text}</li>)}</ul>
              </section>
              {recommendations.length > 0 && (
                <section>
                  <h4>Recommendations</h4>
                  <ul>{recommendations.map((r) => <li key={r.id}>{r.text}</li>)}</ul>
                </section>
              )}
              <p className="muted tiny">Model suggestions, GPU estimates, OEM qualification and pricing are planning assumptions. Unknown product supportability remains unknown.</p>
            </div>
          </DialogContent>
          <DialogActions>
            <button type="button" className="btn" onClick={() => exportDesign({ version: '12', design: d, sizing: c, findings: issues })}>Export JSON</button>
            <button type="button" className="btn" onClick={() => window.print()}>Print</button>
            <button type="button" className="btn primary" onClick={() => setOpen(false)} data-testid="summary-close">Close</button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
