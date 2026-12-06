import { useMemo, useState } from 'react';
import { Background, Controls, MarkerType, Position, ReactFlow, type Node, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { uncoveredRequirements } from '../../ai/architecture';
import { useImport } from '../../state/importStore';
import { proposalLayout } from '../../graph/proposal';
import { download } from '../../exports/solution';
import { exportProposalWorkbook, proposalPackage, proposalReport, proposalSvg } from '../../exports/proposal';

function Sources({ ids }: { ids: string[] }) {
  const documents = useImport((s) => s.documents);
  if (!ids.length) return <p className="note">No direct source citation; treat as a proposal or unresolved item.</p>;
  return <details><summary>Source references ({ids.length})</summary>{ids.map((id) => {
    const doc = documents.find((d) => d.blocks.some((b) => b.id === id));
    const block = doc?.blocks.find((b) => b.id === id);
    return <blockquote key={id}><strong>{doc?.name} / {block?.locator}</strong><pre>{block?.text}</pre></blockquote>;
  })}</details>;
}

export function ProposalArchitecture({ compact = false }: { compact?: boolean }) {
  const session = useImport();
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const proposal = session.proposal?.proposal;
  const graph = useMemo(() => {
    if (!proposal) return { nodes: [], edges: [] };
    const layout = proposalLayout(proposal);
    const nodes: Node[] = layout.nodes.map(({ component: c, x, y, width, height }) => ({
      id: c.id, position: { x, y }, sourcePosition: Position.Right, targetPosition: Position.Left,
      style: { width, minHeight: height, border: '2px solid #0f6cbd', borderStyle: c.basis === 'Document' ? 'solid' : 'dashed', borderRadius: 8, background: '#fff', color: '#172b3a' },
      data: { label: <><strong>{c.name}</strong><span className="proposal-node-type">{c.type}</span><small>{c.basis} / {c.id}</small></> },
      ariaLabel: `${c.name}. ${c.type}. ${c.basis}. ${c.responsibility}`,
    }));
    const edges: Edge[] = proposal.connections.map((edge) => ({
      id: edge.id, source: edge.source, target: edge.target, label: edge.name, type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed }, style: { stroke: '#516578', strokeWidth: 2 },
      labelStyle: { fontSize: 12, fill: '#172b3a' }, labelBgStyle: { fill: '#fff', fillOpacity: 0.95 },
      ariaLabel: `${edge.name}: ${edge.source} to ${edge.target}. ${edge.data}. ${edge.protocol}. ${edge.security}`,
    }));
    return { nodes, edges };
  }, [proposal]);
  if (!session.proposal || !proposal) return null;
  const result = session.proposal;
  const component = proposal.components.find((c) => c.id === selected);
  const connection = proposal.connections.find((c) => c.id === selected);
  const uncovered = uncoveredRequirements(proposal);
  const exportResult = async (kind: 'json' | 'svg' | 'xlsx' | 'report') => {
    setError(''); setExporting(true);
    try {
      if (kind === 'json') download(JSON.stringify(proposalPackage(result, session.documents, session.proposalReviewed), null, 2), 'application/json', 'architecture-proposal.json');
      else if (kind === 'svg') download(proposalSvg(result), 'image/svg+xml', 'conceptual-architecture.svg');
      else if (kind === 'xlsx') download(await exportProposalWorkbook(result, session.documents), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'architecture-proposal.xlsx');
      else {
        const win = window.open('', '_blank');
        if (!win) throw new Error('Allow the report window to open, then choose Print / Save as PDF.');
        win.opener = null;
        win.document.write(proposalReport(result, session.documents, session.proposalReviewed)); win.document.close();
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Proposal export failed.'); }
    finally { setExporting(false); }
  };
  return <section className={`proposal-architecture ${compact ? 'compact' : ''}`} aria-label="Generated architecture proposal">
    <header className="proposal-heading">
      <div><h2>{proposal.project.name}</h2><p>{proposal.project.summary}</p></div>
      <p className="import-badge">AI-generated / Conceptual / Not sized / {session.proposalReviewed ? 'Marked reviewed' : 'Needs review'}</p>
    </header>
    <p className="note">This diagram is a separate, memory-only proposal, not your saved infrastructure design. Proposed decisions are not document facts or verified product capabilities. Review citations and all connections.</p>
    {error && <p role="alert" className="import-error">{error}</p>}
    <div className="import-actions">
      {compact
        ? <button className="btn primary" onClick={() => { session.setProposalVisible(true); session.setOpen(false); }}>Open generated architecture</button>
        : <button className="btn primary" onClick={() => session.setOpen(true)}>Refine proposal / review documents</button>}
      <button className="btn" onClick={() => session.setProposalReviewed(!session.proposalReviewed)}>{session.proposalReviewed ? 'Reopen review' : 'Mark proposal reviewed'}</button>
      {(['json', 'svg', 'xlsx', 'report'] as const).map((kind) => <button key={kind} className="btn" disabled={exporting} onClick={() => void exportResult(kind)}>{kind === 'report' ? 'Proposal report / Print to PDF' : `Proposal ${kind.toUpperCase()}`}</button>)}
    </div>
    <div className="proposal-diagram" data-testid="proposal-diagram">
      <ReactFlow key={result.generatedAt} nodes={graph.nodes} edges={graph.edges} fitView fitViewOptions={{ padding: 0.15 }} minZoom={0.1} maxZoom={2} nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false}
        onNodeClick={(_, node) => setSelected(node.id)} onEdgeClick={(_, edge) => setSelected(edge.id)} onPaneClick={() => setSelected('')}
        proOptions={{ hideAttribution: true }} aria-label="Generated conceptual architecture">
        <Background /><Controls showInteractive={false} />
      </ReactFlow>
    </div>
    {(component || connection) && <article className="import-card" aria-label="Selected architecture element">
      {component && <><h3>{component.name}</h3><p>{component.responsibility}</p><p><strong>Deployment:</strong> {component.deployment}</p><p><strong>Basis:</strong> {component.basis}</p><p>Requirements: {component.requirementIds.join(', ') || 'Proposed supporting component'}</p><Sources ids={component.sourceIds} /></>}
      {connection && <><h3>{connection.name}</h3><p>{connection.source} → {connection.target}</p><p><strong>Data:</strong> {connection.data}</p><p><strong>Protocol:</strong> {connection.protocol}</p><p><strong>Security:</strong> {connection.security}</p><p><strong>Basis:</strong> {connection.basis}</p><p>Requirements: {connection.requirementIds.join(', ') || 'Proposed supporting flow'}</p><Sources ids={connection.sourceIds} /></>}
    </article>}
    <details open><summary>Project objectives and scope</summary><h3>Objectives</h3><BulletList items={proposal.project.objectives} /><h3>Scope</h3><BulletList items={proposal.project.scope} /><Sources ids={proposal.project.sourceIds} /></details>
    <details open><summary>Use cases ({proposal.useCases.length})</summary>{proposal.useCases.map((useCase) => <article className="import-card" key={useCase.id}>
      <h3>{useCase.name} <small>{useCase.kind}</small></h3><p>{useCase.objective}</p>
      <p><strong>Actors:</strong> {useCase.actors.join(', ')}</p><p><strong>Inputs:</strong> {useCase.inputs.join(', ')}</p><p><strong>Outputs:</strong> {useCase.outputs.join(', ')}</p><BulletList items={useCase.workflow} />
      {useCase.aiDetails && <><h4>AI use-case details</h4>{Object.entries(useCase.aiDetails).map(([key, value]) => <p key={key}><strong>{key.replace(/([A-Z])/g, ' $1')}:</strong> {Array.isArray(value) ? value.join('; ') : value}</p>)}</>}
      <p>Requirements: {useCase.requirementIds.join(', ')}</p><Sources ids={useCase.sourceIds} />
    </article>)}</details>
    <details open><summary>Connectivity, deployment and other constraints ({proposal.constraints.length})</summary>{proposal.constraints.map((c) => <article key={c.id} className="import-card"><h3>{c.area} / {c.basis}</h3><p>{c.statement}</p><p>Requirements: {c.requirementIds.join(', ')}</p><Sources ids={c.sourceIds} /></article>)}</details>
    <details><summary>All connections and data flows ({proposal.connections.length})</summary>{proposal.connections.map((c) => <article key={c.id} className="import-card"><h3>{c.name} / {c.basis}</h3><p>{c.source} → {c.target}</p><p>Data: {c.data}</p><p>Protocol: {c.protocol}</p><p>Security: {c.security}</p><Sources ids={c.sourceIds} /></article>)}</details>
    <details><summary>Requirements and traceability ({proposal.requirements.length})</summary>
      {!!uncovered.length && <p className="import-error">No design coverage: {uncovered.map((r) => r.id).join(', ')}. Resolve these before accepting the design.</p>}
      {proposal.requirements.map((r) => <article key={r.id} className="import-card"><h3>{r.id} / {r.category} / {r.priority}</h3><p>{r.text}</p><p>Components: {proposal.components.filter((c) => c.requirementIds.includes(r.id)).map((c) => c.name).join(', ') || 'None; review constraints, decisions and open questions.'}</p><p>Connections: {proposal.connections.filter((c) => c.requirementIds.includes(r.id)).map((c) => c.name).join(', ') || 'None'}</p><Sources ids={r.sourceIds} /></article>)}
    </details>
    <details><summary>Design decisions and alternatives ({proposal.decisions.length})</summary>{proposal.decisions.map((d) => <article key={d.id} className="import-card"><h3>{d.title} / {d.basis}</h3><p>{d.rationale}</p><p>Alternatives: {d.alternatives.join('; ')}</p><Sources ids={d.sourceIds} /></article>)}</details>
    <details open><summary>Assumptions ({proposal.assumptions.length}) and open questions ({proposal.questions.length})</summary>{proposal.assumptions.map((a) => <article key={a.id} className="import-card"><h3>Assumption: {a.statement}</h3><p>{a.reason}</p><Sources ids={a.sourceIds} /></article>)}{proposal.questions.map((q) => <article key={q.id} className="import-card"><h3>{q.question}</h3><p>{q.impact}</p><Sources ids={q.sourceIds} /></article>)}</details>
    <details><summary>Phased delivery and risks</summary>{proposal.phases.map((p, index) => <article className="import-card" key={index}><h3>{p.name}</h3><p>{p.scope}</p><p>Components: {p.componentIds.join(', ')}</p><BulletList items={p.exitCriteria} /></article>)}{proposal.risks.map((r, index) => <article key={index} className="import-card"><h3>{r.description}</h3><p>{r.mitigation}</p><Sources ids={r.sourceIds} /></article>)}</details>
    <details open><summary>Detailed sizing: additional inputs required</summary><p>{proposal.sizing.explanation}</p><BulletList items={proposal.sizing.requiredInputs} /><p className="note">No server/GPU counts, costs or compliance status are calculated from this proposal. For supported Azure Local infrastructure, use the separate reviewed sizing workflow; arbitrary application architectures are not converted into Azure Local deployments.</p></details>
    <details><summary>Generation and extraction warnings</summary><BulletList items={result.warnings} /><p>Model: {result.model} / Generated: {result.generatedAt}</p></details>
  </section>;
}

function BulletList({ items }: { items: string[] }) {
  return <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>;
}
