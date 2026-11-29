import { useEffect, useId, useState } from 'react';
import { Switch } from '@fluentui/react-components';
import { RANGES, type Design, type NumericKey } from '../../domain/design';
import { useDesign } from '../../state/designStore';
import { FieldHelp, FieldLabel } from './FieldHelp';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function NumField({ k, label, unit, hint }: { k: NumericKey; label: string; unit?: string; hint?: string }) {
  const value = useDesign((s) => s.design[k]);
  const set = useDesign((s) => s.set);
  const [min, max, step] = RANGES[k];
  const display = value === null ? '' : String(value);
  const [text, setText] = useState(display);
  const id = useId();
  useEffect(() => {
    if (value === null ? text !== '' : Number(text) !== value) setText(display);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div className="field">
      <FieldLabel k={k} label={label} unit={unit} htmlFor={id} />
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text}
        data-testid={`field-${k}`}
        onChange={(e) => {
          setText(e.target.value);
          if (k === 'licenseRate' && e.target.value === '') {
            set('licenseRate', null);
            return;
          }
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n)) set(k, clamp(n, min, max) as Design[NumericKey]);
        }}
        onBlur={() => setText(display)}
      />
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function TextField({ k, label, placeholder }: { k: 'project' | 'sku' | 'catalogId'; label: string; placeholder?: string }) {
  const value = useDesign((s) => s.design[k]);
  const set = useDesign((s) => s.set);
  const id = useId();
  return (
    <div className="field">
      <FieldLabel k={k} label={label} htmlFor={id} />
      <input id={id} type="text" value={value} placeholder={placeholder} data-testid={`field-${k}`} onChange={(e) => set(k, e.target.value as Design[typeof k])} />
    </div>
  );
}

export function SelectField<K extends keyof Design>({ k, label, options, hint, onChange }: { k: K; label: string; options: readonly string[]; hint?: string; onChange?: (v: string) => void }) {
  const value = useDesign((s) => s.design[k]) as string;
  const set = useDesign((s) => s.set);
  const id = useId();
  return (
    <div className="field">
      <FieldLabel k={k} label={label} htmlFor={id} />
      <select id={id} value={value} data-testid={`field-${k}`} onChange={(e) => (onChange ? onChange(e.target.value) : set(k, e.target.value as Design[K]))}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function Toggle({ k, label, hint, disabled = false }: { k: 'k8s' | 'dr' | 'ahub' | 'externalStorage' | 'dataResidency' | 'operatorSovereignty' | 'airGap' | 'keyControl'; label: string; hint?: string; disabled?: boolean }) {
  const checked = useDesign((s) => s.design[k]);
  const set = useDesign((s) => s.set);
  return (
    <div className="field toggle">
      <div className="field-label-row">
        <Switch checked={checked} disabled={disabled} label={label} data-testid={`toggle-${k}`} onChange={(_, d) => set(k, d.checked as Design[typeof k])} />
        <FieldHelp k={k} label={label} />
      </div>
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function Segmented<K extends keyof Design>({ k, label, options }: { k: K; label: string; options: readonly string[] }) {
  const value = useDesign((s) => s.design[k]) as string;
  const set = useDesign((s) => s.set);
  return (
    <div className="field">
      <FieldLabel k={k} label={label} id={`seg-${String(k)}`} />
      <div className="segmented" role="radiogroup" aria-labelledby={`seg-${String(k)}`}>
        {options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} className={value === o ? 'on' : ''} data-testid={`seg-${String(k)}-${o}`} onClick={() => set(k, o as Design[K])}>{o}</button>
        ))}
      </div>
    </div>
  );
}
