import { useEffect, useId, useState } from 'react';
import { Switch } from '@fluentui/react-components';
import { RANGES, type Design, type NumericKey } from '../../domain/design';
import { FieldHelp, FieldLabel } from './FieldHelp';
import { useConfig } from './scope';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** A number input with the standard label, unit, help and range. The caller decides where the value is stored. */
export function NumInput({ k, label, unit, hint, value, onValue, range, nullable = false, testid }: {
  k: keyof Design; label: string; unit?: string; hint?: string; value: number | null;
  onValue: (value: number | null) => void; range?: readonly [number, number, number]; nullable?: boolean; testid?: string;
}) {
  const [min, max, step] = range ?? RANGES[k as NumericKey];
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
        data-testid={testid ?? `field-${k}`}
        onChange={(e) => {
          setText(e.target.value);
          if (nullable && e.target.value === '') {
            onValue(null);
            return;
          }
          const n = parseFloat(e.target.value);
          if (Number.isFinite(n)) onValue(clamp(n, min, max));
        }}
        onBlur={() => setText(display)}
      />
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function NumField({ k, label, unit, hint }: { k: NumericKey; label: string; unit?: string; hint?: string }) {
  const { design, set } = useConfig();
  return <NumInput k={k} label={label} unit={unit} hint={hint} value={design[k]} nullable={k === 'licenseRate'} onValue={(v) => set(k, v as Design[NumericKey])} />;
}

export function TextField({ k, label, placeholder }: { k: 'project' | 'sku' | 'catalogId' | 'catalogConfigurationId'; label: string; placeholder?: string }) {
  const { design, set } = useConfig();
  const id = useId();
  return (
    <div className="field">
      <FieldLabel k={k} label={label} htmlFor={id} />
      <input id={id} type="text" value={design[k]} placeholder={placeholder} data-testid={`field-${k}`} onChange={(e) => set(k, e.target.value as Design[typeof k])} />
    </div>
  );
}

export function SelectInput({ k, label, options, hint, value, onValue, testid }: {
  k: keyof Design; label: string; options: readonly string[]; hint?: string; value: string; onValue: (value: string) => void; testid?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <FieldLabel k={k} label={label} htmlFor={id} />
      <select id={id} value={value} data-testid={testid ?? `field-${k}`} onChange={(e) => onValue(e.target.value)}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function SelectField<K extends keyof Design>({ k, label, options, hint, onChange }: { k: K; label: string; options: readonly string[]; hint?: string; onChange?: (v: string) => void }) {
  const { design, set } = useConfig();
  return <SelectInput k={k} label={label} options={options} hint={hint} value={design[k] as string} onValue={(v) => (onChange ? onChange(v) : set(k, v as Design[K]))} />;
}

export function SwitchInput({ k, label, hint, disabled = false, checked, onChecked, testid }: {
  k: keyof Design; label: string; hint?: string; disabled?: boolean; checked: boolean; onChecked: (checked: boolean) => void; testid?: string;
}) {
  return (
    <div className="field toggle">
      <div className="field-label-row">
        <Switch checked={checked} disabled={disabled} label={label} data-testid={testid ?? `toggle-${k}`} onChange={(_, d) => onChecked(d.checked)} />
        <FieldHelp k={k} label={label} />
      </div>
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

export function Toggle({ k, label, hint, disabled = false }: { k: 'k8s' | 'dr' | 'ahub' | 'externalStorage' | 'dataResidency' | 'operatorSovereignty' | 'airGap' | 'keyControl'; label: string; hint?: string; disabled?: boolean }) {
  const { design, set } = useConfig();
  return <SwitchInput k={k} label={label} hint={hint} disabled={disabled} checked={design[k]} onChecked={(checked) => set(k, checked as Design[typeof k])} />;
}

export function Segmented<K extends keyof Design>({ k, label, options }: { k: K; label: string; options: readonly string[] }) {
  const { design, set } = useConfig();
  const value = design[k] as string;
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
