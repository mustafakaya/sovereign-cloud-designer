import { useEffect, useRef, useState } from 'react';
import { architectureApi, generateArchitecture, getArchitectureStatus } from '../../ai/architectureClient';
import type { ArchitectureStatus } from '../../ai/architecture';
import { useImport } from '../../state/importStore';
import { ProposalArchitecture } from './ProposalArchitecture';

export function AIProposalWorkspace({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const session = useImport();
  const [token, setToken] = useState('');
  const [status, setStatus] = useState<ArchitectureStatus | null>(null);
  const [instructions, setInstructions] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { controller.current?.abort(); setConsent(false); setInstructions(''); setError(''); setNotice(''); }, [session.revision]);
  useEffect(() => { setStatus(null); setConsent(false); controller.current?.abort(); }, [token]);
  const run = async (operation: (signal: AbortSignal) => Promise<void>) => {
    setError(''); setNotice(''); setBusy(true); onBusyChange(true);
    const current = new AbortController(); controller.current = current;
    const timer = setTimeout(() => current.abort(new Error('Architecture request exceeded the 150-second limit.')), 150_000);
    try { await operation(current.signal); }
    catch (e) { setError(current.signal.aborted ? 'Architecture request cancelled or timed out. No new proposal was applied.' : e instanceof Error ? e.message : 'Architecture request failed.'); }
    finally { clearTimeout(timer); setBusy(false); onBusyChange(false); }
  };
  return <section className="ai-proposal-workspace" aria-label="AI architecture generation">
    <h2>Generate architecture from your documents</h2>
    <p>Use an approved language model to interpret the entire brief and propose a connected architecture. Supports application modernization, business applications, integration, analytics, infrastructure, edge/IoT, AI and mixed projects—not just sovereign cloud.</p>
    <p>Project name, requirements, use cases, connectivity, deployment, security, operations, data flows, decisions and open questions are reviewed together. Missing capacity numbers do not block an <strong>unsized conceptual diagram</strong>.</p>
    <details open={!status}><summary>Model backend connection</summary>
      <p className="note">API: {architectureApi}. Start the authenticated backend with <code>npm run dev:api</code> after configuring the ignored <code>.env.architect</code> file. A static GitHub Pages site has no model backend by itself.</p>
      <label>Backend access token (memory only)<input type="password" autoComplete="off" value={token} disabled={busy} onChange={(e) => setToken(e.target.value)} /></label>
      <p className="note">This is the backend's access token, NOT your model API key. Model credentials stay on the server. Nothing here is saved to browser storage.</p>
      <button className="btn" disabled={busy || !token.trim()} onClick={() => void run(async (signal) => { setStatus(await getArchitectureStatus(token, signal)); })}>Check model connection</button>
    </details>
    {status && <p role="status">{status.configured ? `Model ready: ${status.provider} / ${status.model}. Destination: ${status.destination}.` : 'Backend connected, but no model is configured. Configure the approved model endpoint on the server.'}</p>}
    {error && <p role="alert" className="import-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <label>{session.proposal ? 'Review instructions for the next proposal revision' : 'Architecture instructions (optional)'}<textarea value={instructions} maxLength={8000} disabled={busy} onChange={(e) => { setInstructions(e.target.value); setConsent(false); }} placeholder="For example: compare cloud and on-premises options; keep the ERP integration; explain private connectivity; detail the customer-service workflow." /></label>
    <p>{session.documents.length} documents selected. AI input budget: {status?.inputCharacters.toLocaleString() ?? '180,000'} characters, including the previous proposal when refining. Inputs above the budget are rejected, not silently truncated.</p>
    <label className="proposal-consent"><input type="checkbox" checked={consent} disabled={!status?.configured || busy} onChange={(e) => setConsent(e.target.checked)} />I authorize sending the extracted text, filenames and extraction warnings from these documents{session.proposal ? ', the previous proposal' : ''} and my instructions through this backend to {status?.destination || 'the configured model service'}. I have verified the destination and its retention/access policies. Charges may apply.</label>
    <div className="import-actions">
      <button className="btn primary" disabled={busy || !status?.configured || !consent || !session.documents.length || (!!session.proposal && !instructions.trim())} onClick={() => void run(async (signal) => {
        if (!status?.configured) throw new Error('Check the model connection before generating.');
        const revision = session.revision;
        const result = await generateArchitecture({
          documents: session.documents, instructions, previousProposal: session.proposal?.proposal ?? null,
          target: { provider: status.provider, model: status.model, destination: status.destination },
        }, token, signal);
        if (signal.aborted || useImport.getState().revision !== revision) throw new Error('The document session changed. No proposal was applied.');
        session.setProposal(result); setInstructions(''); setConsent(false); setNotice('Architecture generated. Review the diagram, facts, proposed decisions and unresolved questions below.');
      })}>{busy ? 'Working...' : session.proposal ? 'Refine architecture proposal' : 'Generate architecture proposal'}</button>
      {busy && <button className="btn" onClick={() => controller.current?.abort()}>Cancel AI request</button>}
    </div>
    {busy && <p role="status">Processing with the configured backend. The existing proposal and saved infrastructure design remain unchanged until a valid response arrives.</p>}
    <ProposalArchitecture compact />
  </section>;
}
