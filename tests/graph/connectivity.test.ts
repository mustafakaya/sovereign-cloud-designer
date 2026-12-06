import { describe, expect, it } from 'vitest';
import { initial, type Design } from '../../src/domain/design';
import { regions, connectivityOptions, regionByName } from '../../src/domain/catalog/connectivity';
import { findings } from '../../src/domain/validation';
import { recommend } from '../../src/domain/recommendations';
import { calculate } from '../../src/domain/sizing';
import { buildGraph } from '../../src/graph/build';

const d = (over: Partial<Design> = {}): Design => ({ ...initial, ...over });
const texts = (over: Partial<Design>) => findings(d(over)).map((f) => f.text);
const graph = (over: Partial<Design> = {}) => buildGraph(d(over));
const ids = (over: Partial<Design>) => new Set(graph(over).nodes.map((n) => n.id));

describe('workload platform availability', () => {
  it('validates enabled AKS even without a service selection and ignores disabled legacy selections', () => {
    expect(texts({ mode: 'Disconnected', k8s: true, services: [] })).toContain('AKS requires release-specific validation.');
    expect(texts({ mode: 'Disconnected', k8s: false, services: ['AKS'] })).not.toContain('AKS requires release-specific validation.');
  });
});

describe('Azure regions (System requirements for Azure Local)', () => {
  it('lists the documented public and Government regions', () => {
    expect(regions.filter((r) => r.cloud === 'Azure public').map((r) => r.name)).toEqual([
      'East US', 'West Europe', 'Australia East', 'Southeast Asia', 'India Central', 'Canada Central', 'Japan East', 'South Central US',
    ]);
    expect(regions.filter((r) => r.cloud === 'Azure Government').map((r) => r.name)).toEqual(['US Gov Virginia', 'Azure Gov Arizona']);
    expect(regionByName('Azure Gov Arizona')?.preview).toBe(true);
  });

  it('multi-rack control plane is only listed for East US, Australia East and South Central US', () => {
    expect(regions.filter((r) => r.multiRack).map((r) => r.name).sort()).toEqual(['Australia East', 'East US', 'South Central US']);
  });

  it('flags an unselected region and a region without multi-rack support', () => {
    expect(texts({})).toContain('Azure region not selected. Choose the Azure region where the Azure Local control-plane resources will be created.');
    const blocker = findings(d({ topology: 'Multi-rack', region: 'West Europe' })).find((f) => f.level === 'Blocker' && f.scope === 'connectivity');
    expect(blocker?.text).toContain('West Europe is not a listed multi-rack control-plane region');
    expect(findings(d({ topology: 'Multi-rack', region: 'East US' })).some((f) => f.level === 'Blocker')).toBe(false);
  });

  it('flags preview and disaggregated gaps without inventing support', () => {
    expect(texts({ region: 'Azure Gov Arizona' })).toContain('Azure Gov Arizona is a preview region for Azure Local.');
    expect(texts({ region: 'Azure Gov Arizona', topology: 'Disaggregated' }).join(' ')).toContain('not listed for disaggregated');
    expect(graph({ region: 'Azure Gov Arizona' }).nodes.find((n) => n.id === 'conn.region')?.support).toBe('Preview / planned');
    expect(graph({}).nodes.find((n) => n.id === 'conn.region')?.support).toBe('Unknown');
    expect(graph({ region: 'East US', topology: 'Multi-rack', vm: 100 }).nodes.find((n) => n.id === 'conn.region')?.support).toBe('Available');
    expect(graph({ region: 'West Europe', topology: 'Multi-rack', vm: 100 }).nodes.find((n) => n.id === 'conn.region')?.support).toBe('Not available');
  });

  it('does not apply regions in disconnected mode', () => {
    expect(texts({ mode: 'Disconnected' }).join(' ')).not.toContain('Azure region');
    expect(ids({ mode: 'Disconnected' }).has('g.connectivity')).toBe(false);
    expect(ids({ mode: 'Disconnected' }).has('conn.region')).toBe(false);
  });

  it('places a single inspectable region inside the management plane and updates its header', () => {
    for (const region of ['West Europe', 'US Gov Virginia', 'Not selected'] as const) {
      const g = graph({ region });
      const card = g.nodes.find((n) => n.id === 'conn.region')!;
      expect(card.parentId).toBe('g.control');
      expect(card.layer).toBe('control');
      expect(g.nodes.filter((n) => n.kind === 'conn-region')).toHaveLength(1);
      expect(g.nodes.find((n) => n.id === 'g.control')?.label).toContain(region);
      expect(g.edges.some((e) => e.source === 'conn.transport' && e.target === card.id)).toBe(true);
    }
  });
});

describe('outbound connectivity options', () => {
  it('offers the five documented topologies', () => {
    expect(connectivityOptions.map((o) => o.id)).toEqual(['Direct outbound', 'Enterprise proxy', 'Arc gateway', 'Enterprise proxy + Arc gateway', 'Private path']);
  });

  it('generates a different connectivity path for each topology', () => {
    const by = (c: Design['connectivity']) => ids({ connectivity: c, region: 'East US' });
    expect(by('Direct outbound')).toContain('conn.perimeter');
    expect(by('Direct outbound').has('conn.proxy')).toBe(false);
    expect(by('Direct outbound').has('conn.arcgw')).toBe(false);
    expect(by('Enterprise proxy')).toContain('conn.proxy');
    expect(by('Enterprise proxy').has('conn.arcgw')).toBe(false);
    expect(by('Arc gateway')).toContain('conn.arcgw');
    expect(by('Arc gateway').has('conn.proxy')).toBe(false);
    for (const id of ['conn.arcgw', 'conn.proxy', 'conn.perimeter']) expect(by('Enterprise proxy + Arc gateway')).toContain(id);
    const priv = by('Private path');
    for (const id of ['conn.arcgw', 'conn.firewall', 'conn.transport']) expect(priv).toContain(id);
    expect(priv.has('conn.perimeter')).toBe(false);
    expect(priv.has('conn.proxy')).toBe(false);
  });

  it('private path uses the chosen transport', () => {
    expect(graph({ connectivity: 'Private path', privateTransport: 'Site-to-site VPN' }).nodes.find((n) => n.id === 'conn.transport')?.label).toBe('Site-to-site VPN');
    expect(graph({ connectivity: 'Private path', privateTransport: 'ExpressRoute' }).nodes.find((n) => n.id === 'conn.transport')?.label).toBe('ExpressRoute');
    expect(graph({ connectivity: 'Enterprise proxy' }).nodes.find((n) => n.id === 'conn.transport')?.label).toBe('Public internet');
  });

  it('chains the outbound path from the datacenter side to the Azure region and then to the control plane', () => {
    const g = graph({ connectivity: 'Enterprise proxy + Arc gateway', region: 'East US' });
    const has = (s: string, t: string) => g.edges.some((e) => e.source === s && e.target === t && e.flow === 'management');
    expect(has('conn.arcgw', 'conn.proxy')).toBe(true);
    expect(has('conn.proxy', 'conn.perimeter')).toBe(true);
    expect(has('conn.perimeter', 'conn.transport')).toBe(true);
    expect(has('conn.transport', 'conn.region')).toBe(true);
    expect(has('g.control', 'g.connectivity')).toBe(true);
    expect(has('g.connectivity', 'plat.instance')).toBe(true);
  });

  it('keeps the connectivity layer between the Azure region plane and the datacenter', () => {
    const g = graph({});
    expect(g.nodes.find((n) => n.id === 'g.connectivity')?.parentId).toBe('frame.root');
    const order = g.nodes.filter((n) => n.parentId === 'frame.root').map((n) => n.id);
    expect(order).toEqual(['g.control', 'g.connectivity', 'frame.sites']);
  });

  it('reports documented considerations per topology', () => {
    expect(texts({ connectivity: 'Direct outbound' }).join(' ')).toContain('more than 100 FQDNs');
    expect(texts({ connectivity: 'Arc gateway' }).join(' ')).toContain('fewer than 30 endpoints');
    const priv = texts({ connectivity: 'Private path', privateTransport: 'ExpressRoute' }).join(' ');
    expect(priv).toContain('2608');
    expect(priv).toContain('/26');
    expect(priv).toContain('Azure Firewall Standard or Premium');
    expect(texts({ connectivity: 'Private path', services: ['Azure Key Vault'] }).join(' ')).toContain('public network access');
    expect(texts({ topology: 'Multi-rack' }).join(' ')).toContain('ExpressRoute');
  });

  it('recommends private path for sovereignty requirements and proxy + Arc gateway for weak public paths', () => {
    const rec = (over: Partial<Design>) => {
      const design = d(over);
      return recommend(design, calculate(design)).map((r) => r.id);
    };
    expect(rec({ dataResidency: true })).toContain('private-path');
    expect(rec({ dataResidency: true, connectivity: 'Private path' })).not.toContain('private-path');
    expect(rec({ connectivity: 'Direct outbound' })).toContain('proxy-arcgw');
    expect(rec({ connectivity: 'Enterprise proxy + Arc gateway' })).not.toContain('proxy-arcgw');
    expect(rec({ mode: 'Disconnected', dataResidency: true })).not.toContain('private-path');
  });
});
