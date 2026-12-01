import { calculate, type Calc } from '../domain/sizing';
import { findings } from '../domain/validation';
import type { Design } from '../domain/design';
import { assessRequirements } from '../domain/requirements/compliance';
import type { Evidence, Requirement } from '../domain/requirements/contracts';
import { buildGraph } from '../graph/build';
import { layoutGraph } from '../graph/layout';
import { computeView } from '../graph/scenarios';
import { routeEdges } from '../graph/routing';
import { iconUrl } from '../ui/icons';
import type { ExtractedDocument } from '../documents/contracts';

export const escapeMarkup = (text: unknown) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const safeCell = (value: unknown) => typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(value) ? "'" + value : value;

function exportCapacity(calc: Calc) {
  return {
    ...calc, knownTotalCores: calc.totalCores, knownHardware: calc.hardware, knownGpuNodes: calc.gpuNodes,
    aiPlans: calc.aiPlans?.map((p) => ({ ...p, plan: { ...p.plan, requiredTps: p.requiredThroughputTps } })),
    totalCores: calc.gpuCapacityUnknown ? null : calc.totalCores,
    hardware: calc.gpuCapacityUnknown ? null : calc.hardware,
    gpuNodes: calc.gpuCapacityUnknown ? null : calc.gpuNodes,
  };
}
export function solutionPackage(design: Design, requirements: Requirement[], evidence: Evidence[], assumptions: string[], documents: ExtractedDocument[] = []) {
  const sizing = calculate(design);
  const units: Record<string, string> = { vm: 'VM', vcpu: 'vCPU/VM', ram: 'GB/VM', disk: 'GB/VM', growth: '%', k8sCpu: 'vCPU', k8sRam: 'GB', k8sStorage: 'GB', cores: 'physical cores/node', nodeRam: 'GB/node', nodeRaw: 'TB/node', concurrent: 'requests', outputTokens: 'tokens/request', latency: 'seconds' };
  return {
    version: '13', memoryOnly: true, design, evidence, assumptions,
    requirements: requirements.map((r) => ({
      ...r,
      sourceDocument: documents.find((d) => d.id === r.sources[0]?.documentId)?.name ?? r.sources[0]?.documentId ?? null,
      sourceSection: r.sources[0]?.section ?? null, sourcePage: r.sources[0]?.page ?? null, sourceExcerpt: r.sources[0]?.text ?? null,
      extractedValue: r.mappings[0]?.value ?? null, unit: units[r.mappings[0]?.field] ?? null,
      mappings: r.mappings.map((m) => ({ ...m, unit: units[m.field] ?? null })),
      sources: r.sources.map((s) => ({ ...s, sourceDocument: documents.find((d) => d.id === s.documentId)?.name ?? s.documentId })),
    })),
    sizing: { ...exportCapacity(sizing), allocations: sizing.allocations?.map((a) => ({ ...a, calc: exportCapacity(a.calc) })) },
    architecture: buildGraph(design, sizing),
    findings: findings(design, sizing), compliance: assessRequirements(requirements, design, evidence),
    caveat: 'Planning candidate. Not a certified or fully supported solution. Evidence is reviewer-attested and scope-specific.',
  };
}
export function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function exportWorkbook(payload: ReturnType<typeof solutionPackage>) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  const sheet = (name: string, headers: string[], rows: unknown[][]) => {
    const worksheet = workbook.addWorksheet(name);
    worksheet.addRow(headers);
    rows.forEach((row) => worksheet.addRow(row.map((v) => safeCell(v) ?? 'Unknown')));
    worksheet.getRow(1).font = { bold: true };
    worksheet.columns.forEach((column) => { column.width = 28; });
  };
  sheet('Requirements', ['ID', 'Customer ID', 'Category', 'Requirement', 'Type', 'Review', 'Source', 'Origin', 'Rule confidence', 'Extracted value', 'Unit'], payload.requirements.map((r) => [r.id, r.customerId, r.category, r.requirement, r.requirementType, r.status, r.sources.map((s) => `${s.sourceDocument} ${s.locator}: ${s.text}`).join('\n'), r.origin, r.confidence, r.extractedValue, r.unit]));
  sheet('Compliance', ['Requirement', 'Status', 'Solution', 'Evidence', 'Explanation', 'Questions'], payload.compliance.map((c) => [c.requirementId, c.status, c.solution, c.evidence, c.explanation, c.questions]));
  sheet('Sizing', ['Site', 'Cluster', 'CPU cores', 'RAM GB', 'Usable TB', 'Raw TB', 'Nodes', 'Clusters', 'Racks', 'Management nodes', 'Dedicated GPU nodes', 'GPUs', 'TCO USD', 'Cluster node distribution'], (payload.sizing.allocations ?? [{ siteId: 'primary', clusterId: 'primary', calc: payload.sizing }]).map((a) => [a.siteId, a.clusterId, a.calc.cpu, a.calc.memory, a.calc.storage, a.calc.rawNeeded, a.calc.nodes, a.calc.clusters, a.calc.racks, a.calc.mgmt, a.calc.gpuCapacityUnknown ? null : a.calc.gpuNodes, a.calc.gpuCount, a.calc.tco, a.calc.clusterDistribution?.join(' + ')]));
  sheet('Assumptions', ['Approved input / assumption'], payload.assumptions.map((a) => [a]));
  sheet('AI Sizing', ['Site', 'Cluster', 'Workload', 'Model', 'GPU', 'Demand tokens/sec', 'GPU count', 'Memory GB/replica reference', 'Total GPU memory reference GB', 'Evidence and limits'], (payload.sizing.allocations ?? []).flatMap((a) => (a.calc.aiPlans ?? []).map((p) => [a.siteId, a.clusterId, p.name, p.model, p.gpu, p.requiredThroughputTps, p.plan.count, p.modelMemoryGb, p.gpuMemoryDemandGb, p.plan.note])));
  sheet('Findings', ['Level', 'Scope', 'Finding'], payload.findings.map((f) => [f.level, f.scope, f.text]));
  const buffer = await workbook.xlsx.writeBuffer();
  download(new Uint8Array(buffer), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'solution-matrices.xlsx');
}

export async function diagramSvg(design: Design) {
  const graph = buildGraph(design);
  const view = computeView(graph, 'overview', {}, null);
  const layout = layoutGraph(graph, view);
  const routes = routeEdges(graph, view.edges, layout.boxes);
  const icons = new Map<string, string>();
  for (const icon of new Set(graph.nodes.flatMap((n) => n.icon ? [n.icon] : []))) {
    const response = await fetch(iconUrl(icon));
    if (!response.ok) throw new Error(`Diagram icon unavailable: ${icon}`);
    const source = await response.text();
    icons.set(icon, `data:image/svg+xml;base64,${btoa(source)}`);
  }
  const out: string[] = [];
  for (const node of graph.nodes) {
    const box = layout.boxes.get(node.id);
    if (!box || node.render === 'frame') continue;
    const group = node.render === 'group';
    out.push(`<g><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="8" fill="${group ? '#f4f8fc' : '#fff'}" stroke="#9fb4ca"/>`);
    if (node.icon) out.push(`<image x="${box.x + 8}" y="${box.y + 7}" width="20" height="20" href="${icons.get(node.icon)}"/>`);
    out.push(`<text x="${box.x + (node.icon ? 32 : 8)}" y="${box.y + 20}" font-size="12" fill="#163a5f">${escapeMarkup(node.label)}</text>`);
    if (!group) out.push(`<foreignObject x="${box.x + 8}" y="${box.y + 28}" width="${box.w - 16}" height="${Math.max(20, box.h - 30)}"><div xmlns="http://www.w3.org/1999/xhtml" style="font:10px sans-serif;overflow-wrap:anywhere">${escapeMarkup(node.sublabel)}${node.count !== undefined ? ` · Count: ${node.count ?? 'Unknown'}` : ''}</div></foreignObject>`);
    out.push('</g>');
  }
  for (const edge of view.edges) {
    const route = routes.get(edge.edge.id);
    const source = layout.boxes.get(edge.source);
    const target = layout.boxes.get(edge.target);
    if (!source || !target) continue;
    const points = route?.points ?? [{ x: source.x + source.w / 2, y: source.y + source.h }, { x: target.x + target.w / 2, y: target.y }];
    out.push(`<polyline points="${points.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="#0f6cbd" stroke-width="1.5" marker-end="url(#arrow)"><title>${escapeMarkup(edge.edge.explanation)}</title></polyline>`);
  }
  const { bounds } = layout;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.w + 80}" height="${bounds.h + 100}" viewBox="${bounds.x - 40} ${bounds.y - 40} ${bounds.w + 80} ${bounds.h + 100}"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#0f6cbd"/></marker></defs><rect x="${bounds.x - 40}" y="${bounds.y - 40}" width="${bounds.w + 80}" height="${bounds.h + 100}" fill="white"/>${out.join('')}<text x="${bounds.x}" y="${bounds.y + bounds.h + 35}" font-size="12">Planning candidate · product, hardware and failover validation required</text></svg>`;
}

export function reportHtml(payload: ReturnType<typeof solutionPackage>, svg: string) {
  const rows = (items: unknown[][]) => items.map((row) => `<tr>${row.map((v) => `<td>${escapeMarkup(v ?? 'Unknown')}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Solution design report</title><style>body{font:13px 'Segoe UI',sans-serif;color:#213547;margin:24px}h1,h2{color:#0f548c}table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{border:1px solid #ccd8e2;padding:6px;overflow-wrap:anywhere;text-align:left}svg{max-width:100%;height:auto}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}@media print{@page{size:A4 landscape;margin:12mm}button{display:none}.diagram{break-before:page;break-after:page}}</style></head><body>
  <button onclick="window.print()">Print / Save as PDF</button><h1>${escapeMarkup(payload.design.project)}</h1>
  <h2>Executive summary</h2><p>${escapeMarkup(payload.caveat)}</p><p>Requirements were interpreted with deterministic local rules and human review, not live AI. Design inputs drive the shared architecture engine. Unknown capability and benchmark claims remain unvalidated.</p>
  <h2>Customer requirements</h2><table><thead><tr><th>ID / type</th><th>Requirement</th><th>Sources</th></tr></thead><tbody>${rows(payload.requirements.map((r) => [r.id + ' / ' + r.requirementType, r.requirement, r.sources.map((s) => `${s.sourceDocument}, ${s.locator}: ${s.text}`).join('\n')]))}</tbody></table>
  <h2>Proposed architecture and explanation</h2><p>Workloads are explicitly placed into site clusters. Management and dedicated GPU pools are separate capacity allocations. Recovery links describe intent, not validated replication or automatic failover.</p><div class="diagram">${svg}</div>
  <h2>Infrastructure and AI/GPU sizing</h2><table><thead><tr><th>Site / cluster</th><th>CPU / RAM / usable storage</th><th>Workload / management / GPU nodes</th><th>GPU count / evidence</th></tr></thead><tbody>${rows((payload.sizing.allocations ?? [{ siteId: 'primary', clusterId: 'primary', calc: payload.sizing }]).map((a) => [a.siteId + ' / ' + a.clusterId, `${a.calc.cpu.toFixed(2)} cores / ${a.calc.memory.toFixed(2)} GB / ${a.calc.storage.toFixed(2)} TB`, `${a.calc.nodes} / ${a.calc.mgmt} / ${a.calc.gpuNodes ?? 'Unknown'}`, `${a.calc.gpuCount ?? 'Unknown'} / ${a.calc.note}`]))}</tbody></table>
  <h2>AI memory and throughput references</h2><table><thead><tr><th>Workload / model / GPU</th><th>Required tokens/sec</th><th>Model GB/replica</th><th>Total memory reference GB</th><th>Limits</th></tr></thead><tbody>${rows((payload.sizing.allocations ?? []).flatMap((a) => (a.calc.aiPlans ?? []).map((p) => [`${a.siteId}/${a.clusterId}: ${p.name} / ${p.model} / ${p.gpu}`, p.requiredThroughputTps, p.modelMemoryGb, p.gpuMemoryDemandGb, p.plan.note])))}</tbody></table>
  <h2>Sovereignty and technical validation findings</h2><ul>${payload.findings.map((f) => `<li>${escapeMarkup(`${f.level} (${f.scope}): ${f.text}`)}</li>`).join('')}</ul>
  <h2>Compliance assessment</h2><table><thead><tr><th>Requirement</th><th>Status</th><th>Proposed solution / explanation</th><th>Evidence / open questions</th></tr></thead><tbody>${rows(payload.compliance.map((c) => [c.requirementId, c.status, c.solution + ' ' + c.explanation, c.evidence + ' ' + c.questions]))}</tbody></table>
  <h2>Approved inputs and engineering assumptions</h2><ul>${payload.assumptions.map((a) => `<li>${escapeMarkup(a)}</li>`).join('')}</ul>
  <h2>Open questions</h2><ul>${payload.requirements.filter((r) => r.requiresClarification).map((r) => `<li>${escapeMarkup(`${r.id}: ${r.clarification} ${r.answer ? 'Answer: ' + r.answer : '(unanswered)'}`)}</li>`).join('')}</ul></body></html>`;
}
