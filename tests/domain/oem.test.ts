import { describe, expect, it } from 'vitest';
import { initial } from '../../src/domain/design';
import { assessOEM, catalogModels, qualifyOEM } from '../../src/domain/catalog/oem';
import { oemSnapshotSchema, type OemSnapshot } from '../../src/domain/catalog/oemSnapshot';

const platformId = '11111111-1111-4111-8111-111111111111';
const configurationId = '22222222-2222-4222-8222-222222222222';
const snapshot: OemSnapshot = {
  version: 1, source: 'https://azurelocalsolutions.azure.microsoft.com/', checkedAt: '2026-12-06T00:00:00Z',
  platforms: [{
    id: platformId, manufacturer: 'Dell Technologies', model: 'AX-Test', qualification: 'Current (2026 or later)',
    configurations: [{
      id: configurationId, name: 'All-flash', architecture: 'Hyperconverged',
      capabilities: ['DisconnectedOperations'], disconnectedRoles: [],
      gpuSupported: true, gpuModels: ['NVIDIA (A2, A10, L4)'], minNodes: 1, maxNodes: 16,
    }],
  }],
};
const design = { ...initial, oem: 'Dell', sku: 'AX-Test', catalogId: platformId, catalogConfigurationId: configurationId };
const now = Date.parse(snapshot.checkedAt);

describe('dated OEM catalog matching', () => {
  it('matches exact IDs and normalized OEM/model names without certifying hardware', () => {
    const q = qualifyOEM(' Dell ', ' ax-test ', platformId, configurationId, snapshot);
    expect(q.status).toBe('Catalog matched');
    if (q.status !== 'Catalog matched') throw new Error('Expected fixture match.');
    expect(q.configuration?.id).toBe(configurationId);
    expect(q.evidence).toBe(`https://azurelocalsolutions.azure.microsoft.com/#/catalog/details/${platformId}`);
    expect(q.message).toContain('not certification');
    expect(catalogModels('Dell', 'test', snapshot)).toHaveLength(1);
    expect(catalogModels('HPE', '', snapshot)).toHaveLength(0);
  });

  it('does not match another manufacturer, model, platform ID or configuration ID', () => {
    for (const [oem, sku, id, config] of [
      ['HPE', 'AX-Test', platformId, configurationId],
      ['Dell', 'Wrong', platformId, configurationId],
      ['Dell', 'AX-Test', configurationId, configurationId],
      ['Dell', 'AX-Test', platformId, platformId],
    ]) expect(qualifyOEM(oem, sku, id, config, snapshot).status).toBe('Not found');
    expect(qualifyOEM('Dell', '', '', '', snapshot).status).toBe('Incomplete');
  });

  it('requires configuration-level evidence and does not infer the management role', () => {
    const result = assessOEM({ ...design, mode: 'Disconnected' }, { snapshot, now });
    expect(result.checks.find((c) => c.name === 'Disconnected operations')?.status).toBe('Listed');
    expect(result.checks.find((c) => c.name === 'Dedicated management cluster role')?.status).toBe('Unknown');
    const modelOnly = assessOEM({ ...design, catalogConfigurationId: '', mode: 'Disconnected' }, { snapshot, now });
    expect(modelOnly.qualification.status).toBe('Catalog matched');
    expect(modelOnly.checks.find((c) => c.name === 'Disconnected operations')?.status).toBe('Unknown');
  });

  it('distinguishes missing capability metadata from an explicit absence', () => {
    const data = structuredClone(snapshot);
    data.platforms[0].configurations[0].capabilities = null;
    expect(assessOEM({ ...design, mode: 'Disconnected' }, { snapshot: data, now }).checks[0].status).toBe('Unknown');
    data.platforms[0].configurations[0].capabilities = [];
    expect(assessOEM({ ...design, mode: 'Disconnected' }, { snapshot: data, now }).checks[0].status).toBe('Not listed');
  });

  it('checks each exact GPU model, not merely generic GPU support or a substring', () => {
    const result = assessOEM(design, { snapshot, now, gpuModels: ['NVIDIA A10', 'NVIDIA A1', 'NVIDIA H100'] });
    expect(result.checks.find((c) => c.name === 'GPU: NVIDIA A10')?.status).toBe('Listed');
    expect(result.checks.find((c) => c.name === 'GPU: NVIDIA A1')?.status).toBe('Not listed');
    expect(result.checks.find((c) => c.name === 'GPU: NVIDIA H100')?.status).toBe('Not listed');
  });

  it('does not equate hyperconverged metadata with rack-aware or multi-rack support', () => {
    expect(assessOEM({ ...design, topology: 'Disaggregated' }, { snapshot, now }).checks.find((c) => c.name === 'Topology')?.status).toBe('Not listed');
    expect(assessOEM({ ...design, topology: 'Rack-aware cluster' }, { snapshot, now }).checks.find((c) => c.name === 'Topology')?.status).toBe('Unknown');
  });

  it('flags a snapshot beyond the 14-day freshness threshold and future timestamps', () => {
    expect(assessOEM(design, { snapshot, now: now + 14 * 86_400_000 }).stale).toBe(false);
    expect(assessOEM(design, { snapshot, now: now + 14 * 86_400_000 + 1 }).stale).toBe(true);
    expect(assessOEM(design, { snapshot, now: now - 6 * 60_000 }).stale).toBe(true);
  });

  it('rejects invalid, empty and duplicate-ID snapshots instead of silently accepting them', () => {
    expect(oemSnapshotSchema.safeParse({ ...snapshot, platforms: [] }).success).toBe(false);
    expect(oemSnapshotSchema.safeParse({ ...snapshot, checkedAt: 'invalid' }).success).toBe(false);
    const data = structuredClone(snapshot);
    data.platforms[0].configurations.push(data.platforms[0].configurations[0]);
    expect(oemSnapshotSchema.safeParse(data).success).toBe(false);
  });
});
