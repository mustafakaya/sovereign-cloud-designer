import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { importDocuments } from '../../documents/import';
import { analyzeDocuments, conflicts } from '../../domain/requirements/analyze';
import { CATEGORIES, MAPPING_FIELDS, evidenceSchema, requirementSchema, type MappingValue, type Requirement } from '../../domain/requirements/contracts';
import { emptySolution, previewMapping, requiredApprovals } from '../../domain/requirements/mapping';
import { assessRequirements, configurationFingerprint } from '../../domain/requirements/compliance';
import { initial, type Design } from '../../domain/design';
import { toSolution } from '../../domain/solution';
import { useImport } from '../../state/importStore';
import { useDesign } from '../../state/designStore';
import { useArchitecture } from '../../state/useArchitecture';
import { SolutionEditor } from '../config/SolutionEditor';
import { clusterLabel } from '../config/SiteSections';
import { diagramSvg, download, exportWorkbook, reportHtml, solutionPackage } from '../../exports/solution';
import { AIProposalWorkspace } from './AIProposalWorkspace';

const STEPS = ['Upload documents', 'Requirements analysis', 'Requirements review', 'Architecture generation', 'Validation & compliance', 'Export solution'];

export function ImportWorkspace() {
  const session = useImport();
  const design = useDesign((s) => s.design);
  const beginImport = useDesign((s) => s.beginImport);
  const transient = useDesign((s) => s.transient);
  const leaveImport = useDesign((s) => s.leaveImport);
  const { issues } = useArchitecture();
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [draft, setDraft] = useState(emptySolution);
  const [base, setBase] = useState<Design>(initial);
  const [approvals, setApprovals] = useState<Record<string, string>>({});
  const [mappingApproved, setMappingApproved] = useState(false);
  const [generated, setGenerated] = useState('');
  const [reviewedRequirement, setReviewedRequirement] = useState('');
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [attestation, setAttestation] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    setApprovals({}); setGenerated(''); setMappingApproved(false);
    setBase(initial); setDraft(emptySolution()); setStep(session.documents.length ? 1 : 0);
    setEvidenceDescription(''); setEvidenceUrl(''); setAttestation(false);
  }, [session.revision]);
  useEffect(() => {
    if (!transient && !session.documents.length && !session.proposal) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [transient, session.documents.length, session.proposal]);
  const previewResult = useMemo(() => {
    try { return { preview: previewMapping(base, session.requirements, draft), error: '' }; }
    catch (e) { return { preview: null, error: e instanceof Error ? e.message : 'Mapping validation failed.' }; }
  }, [base, session.requirements, draft]);
  const preview = previewResult.preview;
  const inputs = requiredApprovals(preview?.design.solution ?? draft);
  const unapproved = inputs.filter((i) => approvals[i.path] !== JSON.stringify(i.value));
  const missing = [...(preview?.missing ?? []), ...unapproved.map((i) => `${i.label} needs explicit confirmation.`)];
  const fingerprint = JSON.stringify({ design: preview?.design, requirements: session.requirements });
  const currentGeneration = generated === fingerprint && transient && configurationFingerprint(design) === configurationFingerprint(preview?.design ?? initial);
  useEffect(() => {
    if (generated && preview && configurationFingerprint(design) !== configurationFingerprint(preview.design)) setMappingApproved(false);
  }, [design, generated, preview]);
  const compliance = assessRequirements(session.requirements, currentGeneration ? design : preview?.design ?? base, session.evidence, currentGeneration ? [] : missing);
  const accepted = session.requirements.filter((r) => r.status === 'Accepted');
  const clusters = draft.sites.flatMap((s) => s.clusters);
  const run = async (action: () => Promise<void>) => {
    setError(''); setBusy(true);
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : 'Operation failed.'); }
    finally { setBusy(false); setStatus(''); }
  };
  const edit = (r: Requirement, patch: Partial<Requirement>) => { session.edit(r.id, patch); setMappingApproved(false); };
  const upload = (files: File[]) => void run(async () => {
    controller.current = new AbortController();
    const documents = await importDocuments(files, controller.current.signal, setStatus);
    const requirements = analyzeDocuments(documents);
    if (transient) leaveImport();
    session.load(documents, requirements);
    setStep(1); setApprovals({}); setGenerated(''); setMappingApproved(false);
  });
  const exportSolution = (kind: 'json' | 'xlsx' | 'svg' | 'report') => void run(async () => {
    if (!currentGeneration) throw new Error('Review and generate this revision before exporting numeric solution results.');
    const payload = solutionPackage(design, session.requirements, session.evidence, inputs.map((i) => `${i.path} = ${JSON.stringify(i.value)} (explicitly approved)`), session.documents);
    if (kind === 'json') download(JSON.stringify({ ...payload, documents: session.documents }, null, 2), 'application/json', 'rfp-solution.json');
    else if (kind === 'xlsx') await exportWorkbook(payload);
    else {
      const svg = await diagramSvg(design);
      if (kind === 'svg') download(svg, 'image/svg+xml', 'architecture.svg');
      else {
        const html = reportHtml(payload, svg);
        const win = window.open('', '_blank');
        if (!win) throw new Error('Allow the report window to open, then choose Print / Save as PDF.');
        win.opener = null;
        win.document.write(html); win.document.close();
      }
    }
  });
  const clear = () => {
    if (!confirm('Clear this memory-only session? Export it first if you need to keep it.')) return;
    controller.current?.abort();
    if (transient) leaveImport();
    session.clear(); setDraft(emptySolution()); setApprovals({}); setGenerated(''); setStep(0); setError('');
  };
  return <Dialog open={session.open} onOpenChange={(_, data) => { if (!busy && !aiBusy) session.setOpen(data.open); }}>
    <DialogSurface className="import-surface" aria-label="AI Solution Architect">
      <DialogBody>
        <DialogTitle>AI Solution Architect <span className="import-badge">Document-to-architecture proposals</span></DialogTitle>
        <DialogContent>
          <div className="import-header">
            <p>Upload an RFI/RFP, then use step 2 to generate a general-purpose architecture with an approved model backend. Local extraction stays on this device; model processing requires a connection and your explicit consent.</p>
            <p className="note">Imports and all subsequent design edits are unsaved. Refreshing loses this session. Exports may contain confidential excerpts; choose deliberately.</p>
            <div className="import-actions"><button className="btn" disabled={busy || aiBusy} onClick={() => session.setOpen(false)}>View architecture / close</button><button className="btn" onClick={clear}>Clear session</button></div>
          </div>
          <nav className="import-steps" aria-label="Import workflow">{STEPS.map((title, index) => <button key={title} disabled={busy || aiBusy} className={index === step ? 'active' : ''} aria-current={index === step ? 'step' : undefined} onClick={() => setStep(index)}>{index + 1}. {index === 1 ? 'AI architecture & analysis' : title}</button>)}</nav>
          <p className="note">For document-to-architecture generation, use step 2. Steps 3–6 are the optional, separate Azure Local requirements-mapping and detailed sizing workflow.</p>
          {error && <p className="import-error" role="alert">{error}</p>}
          {previewResult.error && step >= 3 && <p className="import-error" role="alert">{previewResult.error}</p>}
          {busy && <div role="status"><progress /> {status || 'Preparing export...'} <button className="btn" onClick={() => controller.current?.abort()}>Cancel extraction</button></div>}
          {step === 0 && <section>
            <h2>Upload customer documents</h2><p>PDF, DOCX, XLSX, UTF-8 TXT. Up to 20 files, 25 MiB/file, 100 MiB total. OCR is unavailable. Office expansion, page, cell and text budgets also apply.</p>
            <input ref={fileInput} aria-label="RFI/RFP documents" type="file" accept=".pdf,.docx,.xlsx,.txt" multiple disabled={busy || aiBusy} onChange={(e) => { if (e.target.files?.length) upload(Array.from(e.target.files)); e.target.value = ''; }} />
            <p>Uploading a new set replaces this session's extracted requirements, never your saved manual design.</p>
          </section>}
          <section hidden={step !== 1}>
            <AIProposalWorkspace onBusyChange={setAiBusy} />
          </section>
          {step === 1 && <section>
            <h2>Requirements analysis</h2><p>Extraction results below stay local until you authorize AI processing. The separate rules-based sizing workflow (steps 3–6) recognizes explicit patterns only; it is optional and does not generate a general-purpose architecture.</p>
            {!session.documents.length && <p>No documents loaded. Return to Upload documents.</p>}
            {session.documents.map((doc, index) => <article className="import-card" key={`${doc.id}-${index}`}><h3>{doc.name}</h3><p>{doc.blocks.length} readable blocks · {doc.format.toUpperCase()} · {doc.bytes.toLocaleString()} bytes</p>
              <ul>{doc.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul><details><summary>Original extracted content</summary>{doc.blocks.map((b) => <pre key={b.id}>{b.locator}: {b.text}</pre>)}</details></article>)}
            <p>{session.requirements.length} statements retained. Exact duplicates are consolidated with all original source references. Unrecognized statements remain for manual review.</p>
          </section>}
          {step === 2 && <section>
            <h2>Requirements Intelligence Dashboard</h2>
            <div className="import-actions"><button className="btn" onClick={() => session.add(requirementSchema.parse({ id: `MAN-${crypto.randomUUID()}`, customerId: '', category: 'Infrastructure', subcategory: '', requirement: 'New requirement', requirementType: 'Mandatory', priority: 'High', origin: 'Manual', confidence: 1, sources: [], mappings: [], status: 'Extracted', requiresClarification: true, clarification: 'Specify the design input and evidence.', answer: '', clusterId: '', workloadId: '' }))}>Add requirement manually</button></div>
            <p>{accepted.length} accepted / {session.requirements.length} retained statements. Conflicts: {conflicts(session.requirements).map((c) => c.requirements.join(', ')).join('; ') || 'none detected (not a guarantee)'}</p>
            {CATEGORIES.map((category) => <details key={category} open><summary>{category} ({session.requirements.filter((r) => r.category === category).length})</summary>
              {session.requirements.filter((r) => r.category === category).map((r) => <article className="import-card" key={r.id}>
                <h3>{r.id} {r.customerId} <small>{r.origin} · rule confidence {Math.round(r.confidence * 100)}%</small></h3>
                <label>Requirement<textarea value={r.requirement} onChange={(e) => edit(r, { requirement: e.target.value || ' ' })} /></label>
                <div className="import-grid">
                  <label>Category<select value={r.category} onChange={(e) => edit(r, { category: e.target.value as Requirement['category'] })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
                  <label>Type<select value={r.requirementType} onChange={(e) => edit(r, { requirementType: e.target.value as Requirement['requirementType'] })}><option>Mandatory</option><option>Optional</option></select></label>
                  <label>Priority<select value={r.priority} onChange={(e) => edit(r, { priority: e.target.value as Requirement['priority'] })}>{['High', 'Medium', 'Low'].map((p) => <option key={p}>{p}</option>)}</select></label>
                  <label>Review<select value={r.status} onChange={(e) => edit(r, { status: e.target.value as Requirement['status'] })}>{['Extracted', 'Accepted', 'Rejected'].map((s) => <option key={s}>{s}</option>)}</select></label>
                  <label>Destination site<select value={r.clusterId} onChange={(e) => edit(r, { clusterId: e.target.value, workloadId: '' })}><option value="">Select destination</option>{clusters.map((c) => <option key={c.id} value={c.id}>{clusterLabel(draft, c.id)}</option>)}</select></label>
                  <label>Workload group<select value={r.workloadId} onChange={(e) => edit(r, { workloadId: e.target.value })}><option value="">Cluster settings / select workload</option>{clusters.filter((c) => c.id === r.clusterId).flatMap((c) => [...c.vms, ...c.kubernetes, ...c.aiWorkloads]).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
                </div>
                {r.mappings.map((mapping, i) => <div className="import-mapping" key={i}>
                  <select aria-label={`${r.id} mapping field ${i + 1}`} value={mapping.field} onChange={(e) => edit(r, { mappings: r.mappings.map((m, j) => j === i ? { ...m, field: e.target.value as MappingValue['field'] } : m) })}>{MAPPING_FIELDS.map((f) => <option key={f}>{f}</option>)}</select>
                  <input aria-label={`${r.id} extracted value ${i + 1}`} value={String(mapping.value)} onChange={(e) => {
                    const text = e.target.value;
                    const boolean = ['dataResidency', 'operatorSovereignty', 'airGap', 'keyControl'].includes(mapping.field);
                    const numeric = !boolean && !['mode', 'oem', 'sku', 'catalogId', 'services', 'ai', 'gpu'].includes(mapping.field);
                    const value = boolean && ['true', 'false'].includes(text) ? text === 'true' : numeric && text.trim() && Number.isFinite(Number(text)) ? Number(text) : text;
                    edit(r, { mappings: r.mappings.map((m, j) => j === i ? { ...m, value } : m) });
                  }} />
                  <button className="btn sm" onClick={() => edit(r, { mappings: r.mappings.filter((_, j) => i !== j) })}>Remove mapping</button>
                </div>)}
                <button className="btn sm" onClick={() => edit(r, { mappings: [...r.mappings, { field: 'vm', value: 0 }] })}>Add mapping</button>
                <label><input type="checkbox" checked={r.requiresClarification} onChange={(e) => edit(r, { requiresClarification: e.target.checked })} /> Requires clarification</label>
                {r.requiresClarification && <><label>Question<input value={r.clarification} onChange={(e) => edit(r, { clarification: e.target.value })} /></label><label>Answer / resolution<input value={r.answer} onChange={(e) => edit(r, { answer: e.target.value })} /></label></>}
                <details><summary>Source references ({r.sources.length})</summary>{r.sources.map((s, i) => <blockquote key={`${s.id}-${i}`}><strong>{session.documents.find((d) => d.id === s.documentId)?.name ?? s.documentId} · {s.locator} · {s.section}</strong><pre>{s.text}</pre></blockquote>)}</details>
              </article>)}
            </details>)}
          </section>}
          {step === 3 && <section>
            <h2>Architecture generation</h2><p>First configure sites and their workloads. Then return to review to select the destination site and workload for each requirement. Imported values never overwrite the existing workspace automatically.</p>
            <label>Proposal project name<input value={base.project} onChange={(e) => { setBase({ ...base, project: e.target.value }); setMappingApproved(false); }} /></label>
            <div className="import-actions">
              <button className="btn" onClick={() => { setBase(initial); setDraft(emptySolution()); setApprovals({}); setMappingApproved(false); }}>Start empty proposal</button>
              <button className="btn" onClick={() => { setBase(design); setDraft(toSolution(design)); setApprovals({}); setMappingApproved(false); }}>Use current design as reviewed baseline</button>
            </div>
            <SolutionEditor value={draft} onChange={(solution) => { setDraft(solution); setMappingApproved(false); }} />
            <h3>Unsized architecture preview</h3><ul>{draft.sites.map((s) => <li key={s.id}>{s.name} ({s.role})<ul>{s.clusters.map((c) => <li key={c.id}>{c.name}: {c.settings.mode} · {c.settings.topology} · {c.vms.length} VM groups · {c.kubernetes.length} Kubernetes groups · {c.aiWorkloads.length} AI groups</li>)}</ul></li>)}</ul>
            <h3>Proposed mapping changes</h3><ul>{preview?.changes.map((change, i) => <li key={i}>{change}</li>)}</ul>
            {generated && !currentGeneration && <p className="import-error">This proposal differs from the current generated workspace or requirements revision. Use the current design as baseline to preserve canvas edits, or explicitly approve regeneration from this proposal.</p>}
            {!!preview?.missing.length && <ul className="import-error">{preview.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
            {!!preview?.unmapped.length && <p className="note">Unmapped accepted requirements remain open: {preview.unmapped.join(', ')}</p>}
            <label><input type="checkbox" checked={mappingApproved} onChange={(e) => setMappingApproved(e.target.checked)} /> Approve this mapping preview; retain all unmapped requirements for validation.</label>
            <h3>Input completeness: {inputs.length ? Math.round((inputs.length - unapproved.length) / inputs.length * 100) : 0}%</h3>
            <p>Completeness means explicit input confirmation, not architecture correctness. Existing defaults are proposed assumptions until each is confirmed. Changes invalidate confirmation of that value.</p>
            <details><summary>Confirm values and engineering assumptions ({unapproved.length} outstanding)</summary>{inputs.map((input) => <label className="import-approval" key={input.path}><input type="checkbox" checked={approvals[input.path] === JSON.stringify(input.value)} onChange={(e) => setApprovals({ ...approvals, [input.path]: e.target.checked ? JSON.stringify(input.value) : '' })} />{input.label} = {JSON.stringify(input.value)}</label>)}</details>
            <button className="btn primary" disabled={!preview || !!preview.missing.length || !mappingApproved || !!unapproved.length || !accepted.length || accepted.some((r) => r.requiresClarification && !r.answer)} onClick={() => {
              if (!preview) return;
              beginImport(preview.design); setGenerated(fingerprint); setStep(4);
            }}>Generate reviewed architecture in memory</button>
          </section>}
          {step === 4 && <section>
            <h2>Validation &amp; compliance</h2>
            {!currentGeneration && <p className="import-error">Generate the current reviewed revision first. Changed requirements, input values or canvas edits require renewed review.</p>}
            {currentGeneration && <><button className="btn" onClick={() => session.setOpen(false)}>Inspect generated architecture</button><ul>{issues.map((f, i) => <li key={i}>{f.level}: {f.text}</li>)}</ul></>}
            <p>OEM configuration validation is pending. User-submitted evidence is not Microsoft certification. Only a qualified reviewer should attest requirement-specific evidence.</p>
            <div className="import-table"><table><thead><tr><th>Requirement / type</th><th>Solution mapping</th><th>Status</th><th>Explanation / evidence / questions</th></tr></thead><tbody>{compliance.map((c) => <tr key={c.requirementId}><td>{c.requirementId}<br />{session.requirements.find((r) => r.id === c.requirementId)?.requirementType}<br />{session.requirements.find((r) => r.id === c.requirementId)?.requirement}</td><td>{c.solution}</td><td>{c.status}</td><td>{c.explanation}<br />{c.evidence}<br />{c.questions}</td></tr>)}</tbody></table></div>
            <details><summary>Add reviewer-attested evidence for this exact revision</summary>
              <label>Requirement<select value={reviewedRequirement} onChange={(e) => setReviewedRequirement(e.target.value)}><option value="">Select</option>{accepted.map((r) => <option key={r.id}>{r.id}</option>)}</select></label>
              <label>Evidence and verification rationale<textarea value={evidenceDescription} onChange={(e) => setEvidenceDescription(e.target.value)} /></label>
              <label>Evidence HTTPS reference (optional)<input value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} /></label>
              <label><input type="checkbox" checked={attestation} onChange={(e) => setAttestation(e.target.checked)} /> I reviewed applicability to this exact requirement, configuration and release; this is not an OEM/Microsoft certification claim.</label>
              <button className="btn" disabled={!currentGeneration || !attestation || !reviewedRequirement || !evidenceDescription.trim()} onClick={() => {
                const parsed = evidenceSchema.safeParse({ id: crypto.randomUUID(), requirementId: reviewedRequirement, description: evidenceDescription, url: evidenceUrl, scope: session.requirements.find((r) => r.id === reviewedRequirement)!.requirement, configuration: configurationFingerprint(design), reviewed: true, reviewedAt: new Date().toISOString() });
                if (!parsed.success) { setError(parsed.error.issues.map((i) => i.message).join('; ')); return; }
                session.addEvidence(parsed.data); setEvidenceDescription(''); setEvidenceUrl(''); setAttestation(false);
              }}>Record evidence review</button>
            </details>
          </section>}
          {step === 5 && <section><h2>Export solution</h2><p>Exports include customer requirement text and provenance. Raw file binaries are not included. Designs are planning candidates, not certified solutions.</p>
            <p className="note">JSON reopening is limited to 25 MiB. Larger exports remain downloadable but cannot be reopened here; re-import the original documents in smaller sets instead.</p>
            {!currentGeneration && <p role="status">Generate the current reviewed revision to enable solution exports.</p>}
            <div className="import-actions">{(['json', 'xlsx', 'svg', 'report'] as const).map((kind) => <button key={kind} className="btn" disabled={!currentGeneration || busy} onClick={() => exportSolution(kind)}>{kind === 'report' ? 'Solution report / Print to PDF' : kind.toUpperCase()}</button>)}</div>
            <button className="btn" onClick={() => download(JSON.stringify({ version: 1, documents: session.documents, requirements: session.requirements }, null, 2), 'application/json', 'requirements-review.json')}>Export unsized requirements and sources JSON</button>
          </section>}
          <div className="import-actions import-footer"><button className="btn" disabled={step === 0 || busy || aiBusy} onClick={() => setStep(step - 1)}>Back</button><button className="btn primary" disabled={step === 5 || busy || aiBusy} onClick={() => setStep(step + 1)}>Continue</button></div>
        </DialogContent>
      </DialogBody>
    </DialogSurface>
  </Dialog>;
}
