import type { ArchitectureResponse } from '../ai/architecture';
import type { ExtractedDocument } from '../documents/contracts';
import { proposalLayout } from '../graph/proposal';
import { escapeMarkup as esc, safeCell } from './solution';

export function proposalPackage(result: ArchitectureResponse, documents: ExtractedDocument[], reviewed: boolean) {
  return { kind: 'architecture-proposal' as const, version: 1 as const, memoryOnly: true, ...result, documents, reviewed, caveat: 'AI-generated unsized conceptual proposal. Review is not compliance, certification or capacity validation.' };
}

function lines(text: string, width: number, max: number) {
  const words = text.split(/\s+/);
  const result: string[] = [];
  for (const word of words) {
    const last = result.length - 1;
    if (last < 0 || result[last].length + word.length + 1 > width) result.push(word);
    else result[last] += ` ${word}`;
  }
  return result.slice(0, max).map((line, i) => line.length > width ? line.slice(0, width - 3) + '...' : i === max - 1 && result.length > max ? line.slice(0, width - 3) + '...' : line);
}

export function proposalSvg(result: ArchitectureResponse) {
  const { proposal } = result;
  const layout = proposalLayout(proposal);
  const positions = new Map(layout.nodes.map((n) => [n.component.id, n]));
  const edges = proposal.connections.map((edge) => {
    const source = positions.get(edge.source)!; const target = positions.get(edge.target)!;
    const x1 = source.x + source.width; const y1 = source.y + source.height / 2;
    const x2 = target.x; const y2 = target.y + target.height / 2;
    const bend = Math.max(80, Math.abs(x2 - x1) / 2);
    return `<g><title>${esc(`${edge.name}: ${edge.data}; ${edge.protocol}; ${edge.security}; ${edge.basis}`)}</title><path d="M${x1} ${y1} C${x1 + bend} ${y1},${x2 - bend} ${y2},${x2} ${y2}" fill="none" stroke="#516578" stroke-width="2" marker-end="url(#arrow)"/></g>`;
  }).join('');
  const nodes = layout.nodes.map(({ component: c, x, y, width, height }) => `<g><title>${esc(`${c.name}: ${c.responsibility}; ${c.deployment}; ${c.basis}`)}</title><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="#fff" stroke="#0f6cbd"/><text x="${x + 12}" y="${y + 22}" font-size="12" fill="#526578">${esc(c.id)} | ${esc(c.basis)}</text>${lines(c.name, 28, 2).map((line, i) => `<text x="${x + 12}" y="${y + 47 + i * 18}" font-size="15" fill="#172b3a">${esc(line)}</text>`).join('')}<text x="${x + 12}" y="${y + 94}" font-size="12" fill="#526578">${esc(lines(c.type, 32, 1)[0])}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="Unsized conceptual architecture"><title>${esc(proposal.project.name)}</title><defs><marker id="arrow" markerWidth="10" markerHeight="8" refX="10" refY="4" orient="auto"><path d="M0 0 L10 4 L0 8" fill="#516578"/></marker></defs><rect width="100%" height="100%" fill="#f3f6f9"/><text x="40" y="26" font-family="sans-serif" font-size="18">${esc(lines(proposal.project.name, 80, 1)[0])}</text><text x="40" y="48" font-family="sans-serif" font-size="12">AI-generated conceptual proposal | Not sized | Verify sources, connections and decisions</text><g font-family="sans-serif">${edges}${nodes}</g></svg>`;
}

export function proposalReport(result: ArchitectureResponse, documents: ExtractedDocument[], reviewed: boolean) {
  const p = result.proposal;
  const refs = (ids: string[]) => ids.map((id) => {
    for (const doc of documents) {
      const source = doc.blocks.find((b) => b.id === id);
      if (source) return `${doc.name} / ${source.locator}: ${source.text}`;
    }
    return id;
  }).join('\n');
  const table = (title: string, headings: string[], rows: unknown[][]) => `<h2>${esc(title)}</h2><table><thead><tr>${headings.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>${esc(p.project.name)}</title><style>body{font:14px system-ui;margin:32px;color:#172b3a}table{border-collapse:collapse;width:100%;margin-bottom:24px}td,th{border:1px solid #ccd5de;padding:8px;white-space:pre-wrap;text-align:left;overflow-wrap:anywhere}svg{max-width:100%;height:auto}h2{break-after:avoid}@media print{button{display:none}tr{break-inside:avoid}}</style></head><body>
  <button onclick="window.print()">Print / Save as PDF</button><h1>${esc(p.project.name)}</h1><p>AI-generated conceptual proposal. ${reviewed ? 'Marked reviewed by user' : 'Not reviewed'}. NOT sized, certified or validated.</p><p>${esc(p.project.summary)}</p>
  ${table('Objectives and scope', ['Objectives', 'Scope'], [[p.project.objectives.join('\n'), p.project.scope.join('\n')]])}
  <h2>Architecture</h2>${proposalSvg(result)}
  ${table('Components', ['ID / name', 'Purpose / deployment', 'Basis / requirements', 'Sources'], p.components.map((c) => [c.id + ' / ' + c.name, c.responsibility + '\n' + c.deployment, c.basis + '\n' + c.requirementIds.join(', '), refs(c.sourceIds)]))}
  ${table('Connections and data flows', ['From / to', 'Flow', 'Protocol / security', 'Basis / sources'], p.connections.map((c) => [c.source + ' -> ' + c.target, c.name + '\n' + c.data, c.protocol + '\n' + c.security, c.basis + '\n' + refs(c.sourceIds)]))}
  ${table('Requirements', ['ID / category', 'Requirement / priority', 'Sources'], p.requirements.map((r) => [r.id + ' / ' + r.category, r.text + '\n' + r.priority, refs(r.sourceIds)]))}
  ${table('Use cases', ['Name / kind', 'Objective / actors', 'Inputs / outputs / workflow', 'AI details (where applicable)'], p.useCases.map((u) => [u.name + ' / ' + u.kind, u.objective + '\n' + u.actors.join(', '), `Inputs: ${u.inputs.join(', ')}\nOutputs: ${u.outputs.join(', ')}\n${u.workflow.join('\n')}`, u.aiDetails ? Object.entries(u.aiDetails).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('; ') : v}`).join('\n') : 'Not an AI use case']))}
  ${table('Constraints', ['Area', 'Statement / basis', 'Sources'], p.constraints.map((c) => [c.area, c.statement + '\n' + c.basis, refs(c.sourceIds)]))}
  ${table('Design decisions', ['Decision / basis', 'Rationale / alternatives', 'Sources'], p.decisions.map((d) => [d.title + '\n' + d.basis, d.rationale + '\nAlternatives: ' + d.alternatives.join('; '), refs(d.sourceIds)]))}
  ${table('Assumptions', ['Assumption', 'Reason', 'Sources'], p.assumptions.map((a) => [a.statement, a.reason, refs(a.sourceIds)]))}
  ${table('Open questions', ['Question', 'Impact / requirements'], p.questions.map((q) => [q.question, q.impact + '\n' + q.requirementIds.join(', ')]))}
  ${table('Phased delivery', ['Phase', 'Scope / components', 'Exit criteria'], p.phases.map((f) => [f.name, f.scope + '\n' + f.componentIds.join(', '), f.exitCriteria.join('\n')]))}
  ${table('Risks', ['Risk', 'Mitigation'], p.risks.map((r) => [r.description, r.mitigation]))}
  <h2>Sizing boundary</h2><p>${esc(p.sizing.explanation)}</p><ul>${p.sizing.requiredInputs.map((s) => `<li>${esc(s)}</li>`).join('')}</ul><h2>Warnings</h2><ul>${result.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul><p>Model: ${esc(result.model)}. Generated: ${esc(result.generatedAt)}.</p></body></html>`;
}

export async function exportProposalWorkbook(result: ArchitectureResponse, documents: ExtractedDocument[]) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  const sheet = (name: string, headers: string[], rows: unknown[][]) => {
    const worksheet = workbook.addWorksheet(name);
    worksheet.addRow(headers);
    for (const row of rows) worksheet.addRow(row.map((v) => safeCell(v) ?? 'Unknown'));
    worksheet.getRow(1).font = { bold: true };
    worksheet.columns.forEach((column) => { column.width = 32; });
  };
  const p = result.proposal;
  sheet('Project', ['Name', 'Summary', 'Status', 'Objectives', 'Scope'], [[p.project.name, p.project.summary, 'AI-generated / conceptual / not sized', p.project.objectives.join('\n'), p.project.scope.join('\n')]]);
  sheet('Requirements', ['ID', 'Category', 'Requirement', 'Priority', 'Sources'], p.requirements.map((r) => [r.id, r.category, r.text, r.priority, r.sourceIds.join(', ')]));
  sheet('Components', ['ID', 'Name', 'Type', 'Responsibility', 'Deployment', 'Basis', 'Requirements', 'Sources'], p.components.map((c) => [c.id, c.name, c.type, c.responsibility, c.deployment, c.basis, c.requirementIds.join(', '), c.sourceIds.join(', ')]));
  sheet('Connections', ['Source', 'Target', 'Name', 'Data', 'Protocol', 'Security', 'Basis', 'Requirements'], p.connections.map((c) => [c.source, c.target, c.name, c.data, c.protocol, c.security, c.basis, c.requirementIds.join(', ')]));
  sheet('Use cases', ['Name', 'Kind', 'Objective', 'Actors', 'Inputs', 'Outputs', 'Workflow', 'AI details'], p.useCases.map((u) => [u.name, u.kind, u.objective, u.actors.join(', '), u.inputs.join(', '), u.outputs.join(', '), u.workflow.join('\n'), u.aiDetails ? JSON.stringify(u.aiDetails) : 'Not applicable']));
  sheet('Constraints', ['Area', 'Statement', 'Basis', 'Sources'], p.constraints.map((c) => [c.area, c.statement, c.basis, c.sourceIds.join(', ')]));
  sheet('Decisions', ['Title', 'Rationale', 'Alternatives', 'Basis'], p.decisions.map((d) => [d.title, d.rationale, d.alternatives.join('\n'), d.basis]));
  sheet('Assumptions', ['Statement', 'Reason'], p.assumptions.map((a) => [a.statement, a.reason]));
  sheet('Questions', ['Question', 'Impact'], p.questions.map((q) => [q.question, q.impact]));
  sheet('Phases', ['Name', 'Scope', 'Exit criteria'], p.phases.map((f) => [f.name, f.scope, f.exitCriteria.join('\n')]));
  sheet('Risks', ['Risk', 'Mitigation'], p.risks.map((r) => [r.description, r.mitigation]));
  sheet('Sizing and warnings', ['Status', 'Explanation', 'Missing inputs', 'Warnings'], [[p.sizing.status, p.sizing.explanation, p.sizing.requiredInputs.join('\n'), result.warnings.join('\n')]]);
  sheet('Sources', ['ID', 'Document', 'Location', 'Text'], documents.flatMap((d) => d.blocks.map((b) => [b.id, d.name, b.locator, b.text])));
  return workbook.xlsx.writeBuffer();
}
