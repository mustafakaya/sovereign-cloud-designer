import { serviceByLabel, statusIn } from '../../domain/catalog/services';
import { slug, type Ctx } from '../builder';

const has = (d: Ctx['d'], label: string) => d.services.includes(label);

export function localServices({ d, b }: Ctx, aiCore: boolean) {
  const hasWorkloads = d.vm > 0 || d.k8s;
  const dcServices = d.services
    .map((l) => serviceByLabel(l))
    .filter((s): s is NonNullable<typeof s> => !!s && s.placement === 'datacenter')
    .filter((s) => !(aiCore && s.label === 'Foundry Local'));
  if (!hasWorkloads && !dcServices.length) return;

  const count = (hasWorkloads ? 1 : 0) + dcServices.length;
  b.group('g.services', {
    kind: 'services-layer',
    layer: 'services',
    parentId: 'site.primary',
    collapsible: true,
    label: 'Local services & application platform',
    sublabel: `${d.mode} availability applied`,
    layout: { dir: 'grid', cols: Math.min(6, count), gap: 10, pad: 10 },
  });
  if (hasWorkloads) {
    b.chip('app.workloads', {
      kind: 'app', layer: 'services', parentId: 'g.services', label: 'Applications & workloads', glyph: 'app',
      sublabel: `${d.vm} VM(s)${d.k8s ? ' · Kubernetes' : ''}`,
    });
  }
  for (const svc of dcServices) {
    b.chip('svc.' + slug(svc.label), {
      kind: 'local-service', layer: 'services', parentId: 'g.services', label: svc.label, icon: svc.icon,
      sublabel: d.mode === 'Disconnected' ? svc.note ?? svc.category : svc.category, support: statusIn(svc, d.mode), supportNote: svc.note,
      focusIn: svc.category === 'Security & governance' ? ['security'] : undefined,
      meta: { service: svc.label },
    });
  }
}

export function platform({ d, c, b }: Ctx) {
  b.group('g.platform', {
    kind: 'platform-layer',
    layer: 'platform',
    parentId: 'site.primary',
    collapsible: true,
    label: 'Azure Local platform',
    sublabel: 'Hypervisor · Arc resource bridge · Storage Spaces Direct / eligible SAN',
    layout: { dir: 'row', gap: 10, pad: 10 },
  });
  const confidential = has(d, 'Confidential VMs');
  const trusted = has(d, 'Trusted Launch VMs');
  const nsg = has(d, 'Network Security Groups');
  b.chip('plat.instance', {
    kind: 'platform-instance', layer: 'platform', parentId: 'g.platform', label: 'Azure Local instance', icon: 'azure-local.svg',
    sublabel: `${c.clusters} cluster(s) · ${d.topology}`,
    focusIn: ['security'],
    badges: nsg ? ['NSG'] : undefined,
    meta: { clusters: c.clusters },
  });
  const vmStatus = serviceByLabel('Azure Local VMs');
  if (d.vm > 0 || has(d, 'Azure Local VMs')) {
    b.chip('plat.vms', {
      kind: 'vms', layer: 'platform', parentId: 'g.platform', label: 'Azure Local VMs', icon: 'vm.svg',
      sublabel: `${d.vm} VM · ${d.vcpu} vCPU · ${d.ram} GB · ${d.disk} GB`,
      support: vmStatus ? statusIn(vmStatus, d.mode) : undefined,
      badges: [confidential ? 'Confidential VMs' : '', trusted ? 'Trusted Launch' : ''].filter(Boolean),
      focusIn: confidential || trusted ? ['security'] : undefined,
      meta: { vm: d.vm },
    });
  }
  if (d.k8s || has(d, 'AKS')) {
    const aks = serviceByLabel('AKS');
    b.chip('plat.k8s', {
      kind: 'k8s', layer: 'platform', parentId: 'g.platform', label: 'Kubernetes (AKS)', icon: 'aks.svg',
      sublabel: `${d.k8sCpu} vCPU · ${d.k8sRam} GB`, support: aks ? statusIn(aks, d.mode) : undefined, supportNote: aks?.note,
      meta: { k8sCpu: d.k8sCpu, k8sRam: d.k8sRam },
    });
  }
}

/** Links the workload flow once compute and storage anchors exist. */
export function workloadLinks({ b, anchors }: Ctx) {
  const compute = anchors.compute[0];
  for (const target of ['plat.vms', 'plat.k8s']) {
    b.link('app.workloads', target, 'workload', 'Runs on', 'Applications run inside Azure Local VMs or Kubernetes clusters.');
    if (compute) b.link(target, compute, 'workload', undefined, 'VMs and Kubernetes consume the compute capacity of the physical nodes.');
    for (const s of anchors.storage) if (s !== compute) b.link(target, s, 'workload', undefined, 'Workload disks are stored on the shared storage layer.');
  }
}
