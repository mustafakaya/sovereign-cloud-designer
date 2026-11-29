import type { Ctx } from '../builder';

export function tenancy({ d, b }: Ctx) {
  if (d.tenancy === 'Single tenant') return;
  const dedicated = d.tenancy === 'Dedicated per tenant';
  b.group('g.tenancy', {
    kind: 'tenancy-layer',
    layer: 'tenancy',
    parentId: 'site.primary',
    collapsible: true,
    label: `Multi-tenancy · ${d.tenancy}`,
    sublabel: 'No second control plane',
    layout: { dir: 'row', gap: 40, pad: 10, justify: 'start' },
  });
  const base = { layer: 'tenancy' as const, parentId: 'g.tenancy', support: 'Requires validation' as const, supportNote: 'Multi-tenancy features and isolation models are roadmap-sensitive; verify release eligibility.' };
  b.chip('ten.operator', {
    ...base, kind: 'tenancy-stage', label: 'Operator boundary', glyph: 'boundary',
    sublabel: `Uses the ${d.mode === 'Connected' ? 'Azure' : 'local'} management plane`, meta: { stage: 'operator' },
  });
  b.chip('ten.zone', {
    ...base, kind: 'tenancy-stage', label: 'Private zone', glyph: 'lock',
    sublabel: dedicated ? 'Dedicated infrastructure' : 'Shared infrastructure', meta: { stage: 'zone' },
  });
  b.chip('ten.pool', { ...base, kind: 'tenancy-stage', label: 'Capacity pool', glyph: 'chart', sublabel: 'Compute · storage · GPU capacity', meta: { stage: 'pool' } });
  b.chip('ten.slice', { ...base, kind: 'tenancy-stage', label: 'Capacity slice', glyph: 'rack', sublabel: 'Quota per tenant', meta: { stage: 'slice' } });
  b.tenants('ten.tenants', {
    ...base, kind: 'tenants', label: 'Tenant workloads', count: d.tenantCount,
    sublabel: dedicated ? 'Physical isolation requirement' : 'Logical isolation requirement', meta: { tenants: d.tenantCount },
  });
  b.link('ten.operator', 'ten.zone', 'tenancy', 'Operates', 'The operator manages one or more private zones.', true);
  b.link('ten.zone', 'ten.pool', 'tenancy', 'Allocates', 'A private zone groups capacity pools.');
  b.link('ten.pool', 'ten.slice', 'tenancy', 'Carves', 'Capacity pools are divided into slices.');
  b.link('ten.slice', 'ten.tenants', 'tenancy', 'Hosts', 'Each tenant receives a capacity slice and runs its workloads there.');
  b.link('plat.instance', 'ten.pool', 'tenancy', 'Supplies capacity', 'The Azure Local platform supplies the compute, storage and GPU capacity that pools are built from.');
}
