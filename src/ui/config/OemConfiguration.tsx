import { useId, useState } from 'react';
import { assessOEM, catalogModels, manufacturerKey, OEM_CATALOG_URL, oemCatalog } from '../../domain/catalog/oem';
import { FieldLabel } from './FieldHelp';
import { TextField } from './fields';
import { useConfig, useConfigScope } from './scope';

const manufacturers = [...new Set(oemCatalog.platforms.map((p) => p.manufacturer))].sort();

export function OemConfiguration() {
  const { design, patch } = useConfig();
  const scope = useConfigScope();
  const [search, setSearch] = useState('');
  const ids = { oem: useId(), search: useId(), model: useId(), configuration: useId() };
  const result = assessOEM(design, { gpuModels: scope?.calc.aiPlans?.map((p) => p.gpu) });
  const q = result.qualification;
  const platform = q.status === 'Catalog matched' ? q.platform : null;
  const models = catalogModels(design.oem, search);
  const currentManufacturer = manufacturers.find((name) => manufacturerKey(name) === manufacturerKey(design.oem)) ?? design.oem;
  const options = ['Not selected', ...manufacturers];
  if (!options.includes(currentManufacturer)) options.push(currentManufacturer);
  return (
    <>
      <div className="field">
        <FieldLabel k="oem" label="OEM" htmlFor={ids.oem} />
        <select id={ids.oem} data-testid="field-oem" value={currentManufacturer} onChange={(e) => {
          setSearch('');
          patch({ oem: e.target.value, sku: '', catalogId: '', catalogConfigurationId: '' });
        }}>
          {options.map((name) => <option key={name}>{name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor={ids.search}>Search catalog models</label>
        <input id={ids.search} type="search" value={search} data-testid="oem-search" onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="field">
        <FieldLabel k="sku" label="Catalog server model" htmlFor={ids.model} />
        <select id={ids.model} data-testid="oem-model" value={platform?.id ?? ''} onChange={(e) => {
          const model = oemCatalog.platforms.find((p) => p.id === e.target.value);
          patch({ sku: model?.model ?? '', catalogId: model?.id ?? '', catalogConfigurationId: '' });
        }}>
          <option value="">Select catalog model</option>
          {platform && !models.some((p) => p.id === platform.id) && <option value={platform.id}>{platform.model} (current selection)</option>}
          {models.map((p) => <option key={p.id} value={p.id}>{p.model}</option>)}
        </select>
        {design.oem !== 'Not selected' && !models.length && <p role="status" className="note">No models match this OEM and search in the snapshot. Check the official catalog or use manual entry.</p>}
      </div>
      <div className="field">
        <FieldLabel k="catalogConfigurationId" label="Hardware configuration" htmlFor={ids.configuration} />
        <select id={ids.configuration} data-testid="oem-configuration" value={q.status === 'Catalog matched' ? q.configuration?.id ?? '' : ''} disabled={!platform} onChange={(e) => patch({ catalogConfigurationId: e.target.value })}>
          <option value="">Select configuration</option>
          {platform?.configurations.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <p className="note" data-testid="oem-status"><strong>{q.status}.</strong> {q.message}</p>
      <p className="note" data-testid="oem-checked">Snapshot checked: {result.checkedAt.slice(0, 10)} (UTC). Refreshed on deployment and weekly; browsing sends no design data to the catalog.</p>
      {result.stale && <p role="alert" className="note">Catalog snapshot is older than 14 days or has an invalid future date. Recheck the official catalog before relying on a match.</p>}
      {platform && (
        <>
          <dl className="facts">
            <div className="fact"><dt>Catalog solution ID</dt><dd>{platform.id}</dd></div>
            <div className="fact"><dt>Qualification generation</dt><dd>{platform.qualification ?? 'Unknown'}</dd></div>
            {q.status === 'Catalog matched' && q.configuration && <div className="fact"><dt>Published cluster range</dt><dd>{q.configuration.minNodes ?? 'Unknown'}-{q.configuration.maxNodes ?? 'Unknown'} nodes</dd></div>}
          </dl>
          <ul className="findings" data-testid="oem-capabilities">
            {result.checks.map((check) => <li key={check.name}><strong>{check.name}: {check.status}.</strong> {check.message}</li>)}
          </ul>
        </>
      )}
      <p className="note">Catalog matching does not certify firmware, the exact bill of materials, release eligibility or the complete architecture. Management-cluster hardware must be validated separately.</p>
      <a href={q.status === 'Catalog matched' ? q.evidence : OEM_CATALOG_URL} target="_blank" rel="noreferrer">Open official catalog entry ↗</a>
      <details className="advanced">
        <summary>Manual model / catalog IDs</summary>
        <TextField k="sku" label="Exact server model / SKU" />
        <TextField k="catalogId" label="Azure Local catalog solution ID" />
        <TextField k="catalogConfigurationId" label="Catalog configuration ID" />
      </details>
    </>
  );
}
