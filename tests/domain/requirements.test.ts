import { describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { extractDocument, readOfficeZip } from '../../src/documents/extract';
import { IMPORT_LIMITS, validateFiles, type ExtractedDocument } from '../../src/documents/contracts';
import { analyzeDocuments, conflicts } from '../../src/domain/requirements/analyze';
import { emptySolution, previewMapping, requiredApprovals } from '../../src/domain/requirements/mapping';
import { assessRequirements, configurationFingerprint } from '../../src/domain/requirements/compliance';
import { requirementSchema } from '../../src/domain/requirements/contracts';
import { initial, solutionSchema, type Design } from '../../src/domain/design';
import { calculate } from '../../src/domain/sizing';
import { toSolution } from '../../src/domain/solution';
import { buildGraph } from '../../src/graph/build';
import { computeView } from '../../src/graph/scenarios';
import { layoutGraph } from '../../src/graph/layout';
import { validateProviderRequirements } from '../../src/ai/provider';
import { reportHtml, safeCell, solutionPackage } from '../../src/exports/solution';
import { useDesign } from '../../src/state/designStore';

const buffer = (bytes: Uint8Array) => Uint8Array.from(bytes).buffer;
const fixture = (text: string, id = 'doc-1'): ExtractedDocument => ({
  id, name: `${id}.txt`, format: 'txt', bytes: text.length, digest: id, warnings: [],
  blocks: [{ id: `${id}:0`, documentId: id, locator: 'Line 1', page: undefined, section: 'Infrastructure', kind: 'paragraph', text }],
});
const proposal = () => {
  const solution = emptySolution();
  solution.sites[0].clusters[0].vms.push({ id: 'group-1', name: 'VMs', count: 10, vcpu: 4, ram: 16, disk: 200, growth: 0, ratio: 4 });
  return solution;
};
const approved = () => {
  const r = analyzeDocuments([fixture('Support 500 VMs with 8 vCPU and 32 GB RAM.')])[0];
  return { ...r, status: 'Accepted' as const, clusterId: 'cluster-1', workloadId: 'group-1' };
};

describe('bounded document extraction', () => {
  it('accepts exact admission limits and rejects excess size/count/type', () => {
    expect(() => validateFiles([{ name: 'a.pdf', size: IMPORT_LIMITS.fileBytes }])).not.toThrow();
    expect(() => validateFiles(Array.from({ length: 4 }, () => ({ name: 'a.txt', size: IMPORT_LIMITS.fileBytes })))).not.toThrow();
    expect(() => validateFiles([{ name: 'a.pdf', size: IMPORT_LIMITS.fileBytes + 1 }])).toThrow('25 MiB');
    expect(() => validateFiles(Array.from({ length: 21 }, () => ({ name: 'a.txt', size: 1 })))).toThrow('20 documents');
    expect(() => validateFiles(Array.from({ length: 5 }, () => ({ name: 'a.txt', size: IMPORT_LIMITS.fileBytes })))).toThrow('100 MiB');
    expect(() => validateFiles([{ name: 'a.html', size: 10 }])).toThrow('Unsupported');
  });
  it('retains TXT line and section provenance and refuses invalid UTF-8', async () => {
    const doc = await extractDocument('rfp.txt', buffer(strToU8('1. Infrastructure\nREQ-001 Support 500 VMs')));
    expect(doc.blocks[1]).toMatchObject({ locator: 'Line 2', section: '1. Infrastructure', text: 'REQ-001 Support 500 VMs' });
    await expect(extractDocument('rfp.txt', buffer(new Uint8Array([0xff, 0xff])))).rejects.toThrow('UTF-8');
    const duplicate = await extractDocument('another-rfp.txt', buffer(strToU8('1. Infrastructure\nREQ-001 Support 500 VMs')));
    expect(duplicate.digest).toBe(doc.digest);
    expect(duplicate.id).not.toBe(doc.id);
    expect(analyzeDocuments([doc, duplicate])[1].sources).toHaveLength(2);
  });
  it('retains DOCX paragraphs, tables and heading location', async () => {
    const zip = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<w:document xmlns:w="urn:test"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Compute</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>REQ-01</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>500 VMs</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>'),
    });
    const doc = await extractDocument('rfp.docx', buffer(zip));
    expect(doc.blocks).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'table', text: 'REQ-01 | 500 VMs', section: 'Compute' })]));
    expect(doc.warnings.join(' ')).toContain('no reliable page');
  });
  it('reads XLSX cached values with exact cell provenance and formula warnings', async () => {
    const { Workbook } = await import('exceljs');
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet('Sizing');
    sheet.getCell('A1').value = 'REQ-2';
    sheet.getCell('B1').value = { formula: '250*2', result: 500 };
    const bytes = await workbook.xlsx.writeBuffer();
    const doc = await extractDocument('sizing.xlsx', buffer(new Uint8Array(bytes)));
    expect(doc.blocks[0].text).toContain('A1: REQ-2 | B1: 500');
    expect(doc.blocks[0].locator).toBe('Sizing!row 1');
    expect(doc.warnings.join(' ')).toContain('formula was not executed');
  }, 20000);
  it('rejects invalid signatures, invalid OOXML, and oversized expanded content', async () => {
    await expect(extractDocument('a.pdf', buffer(strToU8('not pdf')))).rejects.toThrow('signature');
    await expect(extractDocument('a.docx', buffer(zipSync({ 'wrong.xml': strToU8('<a/>') })))).rejects.toThrow('package');
    const zip = zipSync({ 'large.txt': new Uint8Array(IMPORT_LIMITS.expandedBytes + 1) });
    expect(() => readOfficeZip(zip)).toThrow('expanded-content');
  });
});

describe('requirements review and mapping', () => {
  it('retains all sources for duplicates, unknown statements, and distinct scopes', () => {
    const reqs = analyzeDocuments([fixture('Support 500 VMs.\nLocal cryptographic ceremonies shall be audited.'), fixture('Support 500 VMs.', 'doc-2')]);
    expect(reqs).toHaveLength(2);
    expect(reqs[0].sources).toHaveLength(2);
    expect(reqs[1].requiresClarification).toBe(true);
    const a = approved();
    expect(conflicts([a, { ...a, id: 'REQ-other', mappings: [{ field: 'vm', value: 100 }] }])).toHaveLength(1);
    expect(conflicts([a, { ...a, id: 'REQ-other', clusterId: 'different', mappings: [{ field: 'vm', value: 100 }] }])).toHaveLength(0);
  });
  it('previews precise values without modifying the current design or source requirement', () => {
    const solution = proposal();
    const result = previewMapping(initial, [approved()], solution);
    expect(result.design.solution!.sites[0].clusters[0].vms[0]).toMatchObject({ count: 500, vcpu: 8, ram: 32, disk: 200 });
    expect(solution.sites[0].clusters[0].vms[0].count).toBe(10);
    expect(initial.vm).toBe(0);
    expect(requiredApprovals(result.design.solution!).some((i) => i.path.endsWith('/disk'))).toBe(true);
    expect(() => previewMapping(initial, [{ ...approved(), mappings: [{ field: 'vm', value: -1 }] }], solution)).toThrow();
  });
  it('marks missing placement and unsupported targets rather than filling them silently', () => {
    expect(previewMapping(initial, [{ ...approved(), clusterId: '' }], proposal()).missing).toHaveLength(1);
    expect(() => requirementSchema.parse({ ...approved(), mappings: [{ field: '__proto__', value: 'x' }] })).toThrow();
    expect(previewMapping(initial, [{ ...approved(), status: 'Rejected' }], proposal()).changes).toHaveLength(0);
  });
  it('validates provider JSON and rejects unknown provenance or provider approval', () => {
    const documents = [fixture('Support 500 VMs.')];
    const r = analyzeDocuments(documents)[0];
    const context = { documents, requirements: [], design: initial, signal: new AbortController().signal };
    expect(validateProviderRequirements([r], context)).toHaveLength(1);
    expect(() => validateProviderRequirements([{ ...r, status: 'Accepted' }], context)).toThrow('approval');
    expect(() => validateProviderRequirements([{ ...r, sources: [{ ...r.sources[0], text: 'forged' }] }], context)).toThrow('altered');
  });
});

describe('shared multi-site sizing and visualization', () => {
  it('aggregates heterogeneous demands without averaging and includes Kubernetes storage', () => {
    const solution = proposal();
    const cluster = solution.sites[0].clusters[0];
    cluster.vms.push({ id: 'group-2', name: 'Large VMs', count: 2, vcpu: 16, ram: 128, disk: 1000, growth: 0, ratio: 2 });
    cluster.kubernetes.push({ id: 'k8s', name: 'AKS', cpu: 8, ram: 64, storage: 1024, growth: 0, ratio: 1 });
    const result = calculate({ ...initial, solution });
    expect(result.cpu).toBe(10 + 16 + 8);
    expect(result.memory).toBe(160 + 256 + 64);
    expect(result.storage).toBe((2000 + 2000 + 1024) / 1024);
    expect(calculate({ ...initial, solution: toSolution({ ...initial, vm: 100 }) }).cpu).toBe(calculate({ ...initial, vm: 100 }).cpu);
    expect(calculate({ ...initial, solution: toSolution({ ...initial, vm: 100, k8s: true, k8sCpu: 48, k8sRam: 192 }) }).cpu).toBe(calculate({ ...initial, vm: 100, k8s: true, k8sCpu: 48, k8sRam: 192 }).cpu);
  });
  it('handles three sites, active demand and one recovery copy without recursively copying recovery', () => {
    const solution = proposal();
    const cluster = solution.sites[0].clusters[0];
    for (let i = 2; i <= 3; i++) solution.sites.push({ id: `site-${i}`, name: `Site ${i}`, role: i === 3 ? 'Recovery' : 'Active', clusters: [{ ...structuredClone(cluster), id: `cluster-${i}`, vms: i === 2 ? [{ ...cluster.vms[0], id: `vm-${i}`, count: 20 }] : [], kubernetes: [], aiWorkloads: [] }] });
    solution.recovery.push({ id: 'dr', sourceCluster: 'cluster-1', targetCluster: 'cluster-3', capacityPercent: 50, rpo: 15, rto: 60, bandwidth: 10, replication: 'Asynchronous' });
    solution.sites[1].clusters[0].settings.mode = 'Disconnected';
    const d: Design = { ...initial, solution };
    const calc = calculate(d);
    expect(calc.cpu).toBe(10 + 20 + 5);
    expect(calc.allocations).toHaveLength(3);
    expect(calc.allocations![1].calc.mgmt).toBe(3);
    const graph = buildGraph(d, calc);
    expect(new Set(graph.nodes.map((n) => n.id)).size).toBe(graph.nodes.length);
    const ids = new Set(graph.nodes.map((n) => n.id));
    expect(graph.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true);
    expect(graph.edges.find((e) => e.id === 'dr')?.flow).toBe('replication');
    const collapsed = computeView(graph, 'overview', { physical: 'collapsed' }, null);
    const physicalEdges = collapsed.edges.filter((e) => e.source.includes('g.physical') || e.target.includes('g.physical'));
    expect(physicalEdges.some((e) => e.source.includes('cluster-1/') || e.target.includes('cluster-1/'))).toBe(true);
    expect(layoutGraph(graph, collapsed).bounds.w).toBeGreaterThan(0);
    const single = computeView(graph, 'overview', {}, null, { 'site-1/cluster-1/g.physical': 'collapsed' });
    expect(single.hidden.has('site-1/cluster-1/phys.nodes')).toBe(true);
    expect(single.hidden.has('site-2/cluster-2/phys.nodes')).toBe(false);
    expect(graph.nodes.find((n) => n.id === 'site-2/cluster-2/g.control')?.parentId).toBe('site-2/cluster-2/site.primary');
    solution.recovery.push({ ...solution.recovery[0], id: 'reverse', sourceCluster: 'cluster-3', targetCluster: 'cluster-1' });
    expect(solutionSchema.safeParse(solution).success).toBe(false);
  });
  it('sizes dedicated AI groups independently and keeps unsupported GPUs unknown', () => {
    const solution = toSolution({ ...initial, ai: ['RAG'], concurrent: 2 });
    const cluster = solution.sites[0].clusters[0];
    cluster.aiWorkloads.push({ ...cluster.aiWorkloads[0], id: 'second-ai', gpu: 'NVIDIA H100' });
    const result = calculate({ ...initial, solution });
    expect(result.gpuCount).toBeNull();
    expect(result.allocations![0].calc.gpuCount).toBeNull();
    const graph = buildGraph({ ...initial, solution }, result);
    expect(graph.nodes.filter((n) => n.kind === 'gpu')).toHaveLength(2);
    const payload = solutionPackage({ ...initial, solution }, [], [], []);
    expect(payload.sizing.gpuNodes).toBeNull();
    expect(payload.sizing.totalCores).toBeNull();
    expect(payload.sizing.hardware).toBeNull();
    expect(payload.sizing.knownTotalCores).toBeGreaterThan(0);
    cluster.aiWorkloads = [{ ...cluster.aiWorkloads[0], ai: ['Training'] }];
    const training = calculate({ ...initial, solution });
    expect(training.gpuCount).toBeNull();
    expect(training.allocations![0].calc.aiPlans![0].requiredThroughputTps).toBeNull();
  });
  it('applies failure reserve independently to each physical cluster distribution', () => {
    const solution = proposal();
    const cluster = solution.sites[0].clusters[0];
    cluster.vms[0].count = 500;
    cluster.settings.failureReserve = 1;
    const result = calculate({ ...initial, solution });
    expect(result.allocations![0].calc.clusterDistribution).toEqual([14, 14]);
    expect(result.nodes).toBe(28);
    expect(result.clusters).toBe(2);
    expect(result.memory).toBe(8000);
  });
});

describe('compliance and confidentiality boundaries', () => {
  it('assesses AKS service requirements against Kubernetes workloads instead of legacy service selections', () => {
    const solution = proposal();
    const cluster = solution.sites[0].clusters[0];
    cluster.settings.services = ['AKS'];
    const r = { ...approved(), requiresClarification: false, mappings: [{ field: 'services' as const, value: 'AKS' }] };
    const d: Design = { ...initial, solution };
    expect(assessRequirements([r], d, [])[0].status).toBe('Non-compliant');
    cluster.settings.services = [];
    cluster.kubernetes.push({ id: 'aks', name: 'Kubernetes', cpu: 8, ram: 64, storage: 0, growth: 0, ratio: 4 });
    expect(assessRequirements([r], d, [])[0].status).toBe('Requires validation');
  });

  it('requires exact reviewed evidence and invalidates it on any design or requirement change', () => {
    const r = approved();
    const d = previewMapping(initial, [r], proposal()).design;
    expect(assessRequirements([r], d, [])[0].status).toBe('Requires validation');
    const evidence = { id: 'e', requirementId: r.id, description: 'Reviewed test result', url: '', scope: r.requirement, configuration: configurationFingerprint(d), reviewed: true, reviewedAt: '2026-12-01' };
    expect(assessRequirements([r], d, [evidence])[0].status).toBe('Compliant (validated)');
    expect(assessRequirements([r], { ...d, project: 'changed' }, [evidence])[0].status).toBe('Compliant (validated)');
    const changed = structuredClone(d);
    changed.solution!.sites[0].clusters[0].vms[0].count = 1;
    expect(assessRequirements([r], changed, [evidence])[0].status).toBe('Partially compliant');
    expect(assessRequirements([r], d, [evidence], ['missing'])[0].status).toBe('Insufficient information');
  });
  it('does not persist any imported workspace edits and restores the manual design', () => {
    useDesign.getState().leaveImport();
    const manual = { ...initial, project: 'Manual baseline' };
    useDesign.getState().replace(manual);
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    spy.mockClear();
    useDesign.getState().beginImport({ ...initial, project: 'Secret import', solution: proposal() });
    useDesign.getState().set('project', 'Secret edit');
    useDesign.getState().patch({ vm: 100 });
    useDesign.getState().reset();
    useDesign.getState().leaveImport();
    expect(spy).not.toHaveBeenCalled();
    expect(useDesign.getState().design.project).toBe('Manual baseline');
    spy.mockRestore();
  });
  it('escapes report content and spreadsheet formulas without coercing unknown prices to zero', () => {
    expect(safeCell('=HYPERLINK("https://example.test")')).toMatch(/^'/);
    expect(safeCell(' @SUM(1)')).toMatch(/^'/);
    const payload = solutionPackage({ ...initial, project: '<script>evil()</script>', mode: 'Disconnected' }, [], [], []);
    expect(payload.sizing.tco).toBeNull();
    const html = reportHtml(payload, '<svg/>');
    expect(html).not.toContain('<script>evil');
    expect(html).toContain('&lt;script&gt;evil()');
  });
});
