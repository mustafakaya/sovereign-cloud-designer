import type { Design } from './design';
import { gpuSupport } from './catalog/gpus';
import { benchmarks } from './catalog/models';
import type { Calc } from './sizing';
import type { FindingScope } from './validation';

export interface Recommendation {
  id: string;
  scope: FindingScope;
  text: string;
  action?: { label: string; patch: Partial<Design> };
}

/** Suggestions only. Nothing here asserts product support; unknown stays unknown. */
export function recommend(d: Design, c: Calc): Recommendation[] {
  if (d.solution) return [];
  const out: Recommendation[] = [];
  if (d.mode === 'Connected' && (d.dataResidency || d.operatorSovereignty || d.airGap) && d.connectivity !== 'Private path') {
    out.push({ id: 'private-path', scope: 'connectivity', text: 'Sovereignty requirements point to a private path (Azure Firewall explicit proxy + Arc gateway over ExpressRoute or VPN).', action: { label: 'Use private path', patch: { connectivity: 'Private path' } } });
  }
  if (d.mode === 'Connected' && ['Direct outbound', 'Enterprise proxy', 'Arc gateway'].includes(d.connectivity)) {
    out.push({ id: 'proxy-arcgw', scope: 'connectivity', text: 'The documentation recommends enterprise proxy plus Arc gateway for new production deployments on a public path.', action: { label: 'Use proxy + Arc gateway', patch: { connectivity: 'Enterprise proxy + Arc gateway' } } });
  }
  if (d.mode === 'Connected' && d.topology === 'Multi-rack' && d.region !== 'Not selected' && !['East US', 'Australia East', 'South Central US'].includes(d.region)) {
    out.push({ id: 'multirack-region', scope: 'connectivity', text: 'Multi-rack control plane is documented in East US, Australia East and South Central US.', action: { label: 'Use East US', patch: { region: 'East US' } } });
  }
  if (d.airGap && d.mode === 'Connected') {
    out.push({ id: 'airgap-mode', scope: 'sovereignty', text: 'An air-gap requirement points to Disconnected operations.', action: { label: 'Switch to Disconnected', patch: { mode: 'Disconnected' } } });
  }
  if (d.mode === 'Disconnected' && d.services.includes('Azure Monitor')) {
    out.push({ id: 'local-monitor', scope: 'services', text: 'Replace Azure Monitor with local monitoring (SCOM).', action: { label: 'Use local monitoring', patch: { services: [...d.services.filter((s) => s !== 'Azure Monitor'), 'Local monitoring (SCOM)'] } } });
  }
  if (d.ai.length && !gpuSupport.has(d.gpu)) {
    out.push({ id: 'gpu-supported', scope: 'ai', text: 'Choose a GPU from the published Azure Local GPU assignment table.', action: { label: 'Use NVIDIA A10', patch: { gpu: 'NVIDIA A10' } } });
  }
  if (d.ai.length && c.gpuCount === null && d.concurrent <= 8 && benchmarks[d.model]) {
    out.push({ id: 'gpu-benchmarked', scope: 'ai', text: `A published benchmark exists for ${d.model} on NVIDIA A10; selecting it enables a GPU estimate.`, action: { label: 'Use NVIDIA A10', patch: { gpu: 'NVIDIA A10' } } });
  }
  if (d.topology === 'Rack-aware cluster' && (c.cpuNodes > 8 || c.memNodes > 8 || c.storageNodes > 8)) {
    out.push({ id: 'rack-aware-limit', scope: 'infrastructure', text: 'Sizing exceeds the rack-aware node limit; consider Hyperconverged or Multi-rack.', action: { label: 'Use Hyperconverged', patch: { topology: 'Hyperconverged' } } });
  }
  if (d.tenancy !== 'Single tenant' && d.mode === 'Connected' && !d.services.includes('Azure Policy')) {
    out.push({ id: 'tenant-policy', scope: 'tenancy', text: 'Tenant isolation is usually governed with policy; consider adding Azure Policy.', action: { label: 'Add Azure Policy', patch: { services: [...d.services, 'Azure Policy'] } } });
  }
  if (d.dr && d.replication === 'Synchronous' && d.bandwidth < 10) {
    out.push({ id: 'sync-bandwidth', scope: 'dr', text: 'Synchronous replication is sensitive to inter-site bandwidth and latency; validate the WAN.' });
  }
  return out;
}
