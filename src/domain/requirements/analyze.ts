import { catalog } from '../catalog/services';
import { type ExtractedDocument } from '../../documents/contracts';
import { requirementSchema, type MappingValue, type Requirement } from './contracts';

export function analyzeDocuments(documents: ExtractedDocument[]): Requirement[] {
  const requirements: Requirement[] = [];
  const known = new Map<string, Requirement>();
  for (const document of documents) for (const block of document.blocks) {
    const statements = block.text.split(/\n|(?<=[.!?])\s+(?=[A-Z0-9])/).filter((line) => line.trim());
    for (const statement of statements) {
      if (requirements.length >= 10000) throw new Error('Analysis exceeds 10,000 statements. Split the document set; nothing was applied.');
      const key = statement.trim().toLowerCase().replace(/\s+/g, ' ');
      const duplicate = known.get(key);
      if (duplicate) { if (!duplicate.sources.some((s) => s.id === block.id)) duplicate.sources.push({ ...block, text: statement }); continue; }
      const mappings: MappingValue[] = [];
      const addNumber = (field: MappingValue['field'], pattern: RegExp) => {
        const match = pattern.exec(statement);
        if (match) mappings.push({ field, value: Number(match[1].replace(/,/g, '')) });
      };
      addNumber('vm', /([\d,]+)\s*(?:virtual machines?|VMs?)\b/i);
      addNumber('vcpu', /([\d,]+)\s*vCPUs?\b/i);
      addNumber('ram', /([\d,.]+)\s*(?:GB|GiB)\s*(?:of\s*)?(?:RAM|memory)\b/i);
      addNumber('disk', /([\d,.]+)\s*(?:GB|GiB)\s*(?:of\s*)?(?:disk|storage)\b/i);
      addNumber('growth', /([\d,.]+)\s*%\s*(?:annual\s*)?growth/i);
      if (/\b(?:air[- ]?gapped|disconnected|without (?:internet|public cloud)|no internet)\b/i.test(statement)) mappings.push({ field: 'mode', value: 'Disconnected' });
      if (/\bair[- ]?gapped\b/i.test(statement)) mappings.push({ field: 'airGap', value: true });
      if (/\b(?:data (?:must|shall) (?:remain|stay)|data residency|national boundar)/i.test(statement)) mappings.push({ field: 'dataResidency', value: true });
      if (/\boperator sovereignty|local personnel|sovereign operator/i.test(statement)) mappings.push({ field: 'operatorSovereignty', value: true });
      if (/\bcustomer[- ](?:controlled|owned) keys/i.test(statement)) mappings.push({ field: 'keyControl', value: true });
      const oem = /\b(Dell|HPE|Lenovo|Fujitsu|DataON|Cisco)\b/i.exec(statement);
      if (oem) mappings.push({ field: 'oem', value: oem[1] });
      for (const service of catalog) if (statement.toLowerCase().includes(service.label.toLowerCase())) mappings.push({ field: 'services', value: service.label });
      for (const [pattern, value] of [[/\bRAG\b/i, 'RAG'], [/\bagentic\b/i, 'Agentic AI'], [/\bfine[- ]tuning\b/i, 'Fine-tuning'], [/\btraining\b/i, 'Training'], [/\binference\b/i, 'Enterprise assistant']] as const)
        if (pattern.test(statement)) mappings.push({ field: 'ai', value });
      const category: Requirement['category'] = /encryption|privileged|segmentation|security|logging/i.test(statement) ? 'Security'
        : /residen|sovereign|regulat|classification/i.test(statement) ? 'Sovereignty'
        : /gpu|inference|training|rag|agentic/i.test(statement) ? 'AI Infrastructure'
        : oem ? 'OEM Hardware'
        : /datacenter|site|rpo|rto|rack|tenan|availability/i.test(statement) ? 'Architecture'
        : /connect|internet|air.gap|hybrid/i.test(statement) ? 'Deployment'
        : mappings.some((m) => m.field === 'services') ? 'Platform Services' : 'Infrastructure';
      const req = requirementSchema.parse({
        id: `REQ-${String(requirements.length + 1).padStart(3, '0')}`,
        customerId: /\b(?:REQ|RFP|SEC|INF)[-_]\d+\b/i.exec(statement)?.[0] ?? '',
        category, subcategory: '', requirement: statement, requirementType: /\bmay\b|\boptional\b/i.test(statement) ? 'Optional' : 'Mandatory',
        priority: 'High', origin: 'Explicit', confidence: mappings.length ? 0.8 : 0.4,
        sources: [{ ...block, text: statement }], mappings, status: 'Extracted',
        requiresClarification: !mappings.length, clarification: !mappings.length ? 'Clarify the intended design input, placement, and acceptance evidence. Local rules cannot interpret this statement reliably.' : '',
        answer: '', clusterId: '', workloadId: '',
      });
      requirements.push(req); known.set(key, req);
    }
  }
  return requirements;
}

export function conflicts(requirements: Requirement[]) {
  const groups = new Map<string, { value: string; ids: string[] }[]>();
  for (const r of requirements.filter((r) => r.status === 'Accepted')) for (const mapping of r.mappings) {
    if (['ai', 'services'].includes(mapping.field)) continue;
    const key = `${r.clusterId}/${r.workloadId}/${mapping.field}`;
    const variants = groups.get(key) ?? [];
    const value = JSON.stringify(mapping.value);
    const existing = variants.find((v) => v.value === value);
    if (existing) existing.ids.push(r.id); else variants.push({ value, ids: [r.id] });
    groups.set(key, variants);
  }
  return [...groups].filter(([, values]) => values.length > 1).map(([field, variants]) => ({ field, requirements: variants.flatMap((v) => v.ids) }));
}
