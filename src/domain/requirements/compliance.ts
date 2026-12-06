import type { Design } from '../design';
import type { Evidence, Requirement, ComplianceEntry } from './contracts';
import { serviceByLabel, servicesForDesign, statusIn } from '../catalog/services';
import { clusterDesign } from '../solution';

export const configurationFingerprint = (design: Design) => JSON.stringify(design.solution ?? design);

export function assessRequirements(requirements: Requirement[], design: Design, evidence: Evidence[], missing: string[] = []): ComplianceEntry[] {
  const fingerprint = configurationFingerprint(design);
  return requirements.map((r) => {
    const applicable = evidence.filter((e) => e.requirementId === r.id && e.reviewed && e.configuration === fingerprint && e.scope === r.requirement && e.reviewedAt);
    let status: ComplianceEntry['status'] = 'Requires validation';
    let explanation = 'A proposed mapping is not proof of product support or compliance.';
    const cluster = design.solution?.sites.flatMap((s) => s.clusters).find((c) => c.id === r.clusterId);
    const matches = r.mappings.map((mapping) => {
      if (!cluster) return null;
      const vm = cluster.vms.find((w) => w.id === r.workloadId);
      const k8s = cluster.kubernetes.find((w) => w.id === r.workloadId);
      const ai = cluster.aiWorkloads.find((w) => w.id === r.workloadId);
      if (mapping.field === 'services') {
        const service = serviceByLabel(String(mapping.value));
        if (!service) return null;
        if (statusIn(service, cluster.settings.mode) === 'Not available') return false;
        return servicesForDesign(clusterDesign(design, cluster)).includes(String(mapping.value));
      }
      if (mapping.field === 'ai') return ai?.ai.some((s) => s === mapping.value) ?? null;
      const actual = mapping.field === 'vm' ? vm?.count
        : ['vcpu', 'ram', 'disk', 'growth'].includes(mapping.field) ? vm && Reflect.get(vm, mapping.field)
        : mapping.field === 'k8sCpu' ? k8s?.cpu : mapping.field === 'k8sRam' ? k8s?.ram : mapping.field === 'k8sStorage' ? k8s?.storage
        : ['gpu', 'concurrent', 'outputTokens', 'latency'].includes(mapping.field) ? ai && Reflect.get(ai, mapping.field)
        : Reflect.get(cluster.settings, mapping.field);
      return actual === undefined ? null : actual === mapping.value;
    });
    if (r.status !== 'Accepted' || !r.mappings.length || (r.requiresClarification && !r.answer) || missing.length || matches.includes(null)) {
      status = 'Insufficient information'; explanation = 'Review, mapping, clarification or sizing input is incomplete.';
    } else if (matches.includes(false)) {
      status = matches.includes(true) ? 'Partially compliant' : 'Non-compliant';
      explanation = 'At least one requested value is not represented by the current design, or a requested service is unavailable in this mode. Matching values still require support evidence.';
    } else if (applicable.length) {
      status = 'Compliant (validated)'; explanation = 'Reviewer-attested evidence for this exact requirement and design revision. Not Microsoft certification.';
    }
    return { requirementId: r.id, status, solution: r.mappings.map((m) => `${r.clusterId}/${r.workloadId}: ${m.field}=${String(m.value)}`).join('; '), explanation, evidence: applicable.map((e) => `${e.description} ${e.url}`).join('; '), questions: r.clarification + (r.answer ? ` Answer: ${r.answer}` : '') };
  });
}
