// Manual fact editor (REC-13): a plain form for any facts-onc-1 fact, shaped by the fact's kind.
import { useId, useState, type FormEvent } from 'react';
import { factDef, usePreferences, type FactInput } from '../../../application';
import { enumLabel, factLabel } from '../../lib/facts';
import { Button } from '../Button';
import { TextField } from '../TextField';

export interface FactEditorProps {
  id: string;
  initial?: FactInput | undefined;
  today: string;
  onSave: (input: FactInput) => void;
  onCancel: () => void;
  /** Button labels; default Save and Cancel. */
  saveLabel?: string;
  cancelLabel?: string;
}

export function FactEditor({
  id,
  initial,
  today,
  onSave,
  onCancel,
  saveLabel,
  cancelLabel,
}: FactEditorProps) {
  const { t } = usePreferences();
  const def = factDef(id);
  const uid = useId();
  const [scalar, setScalar] = useState<string>(
    initial && !Array.isArray(initial.value) ? String(initial.value) : '',
  );
  const [members, setMembers] = useState<string[]>(
    initial && Array.isArray(initial.value) ? [...(initial.value as string[])] : [],
  );
  const [complete, setComplete] = useState<boolean>(initial?.complete ?? false);
  const [observedAt, setObservedAt] = useState<string>(initial?.observedAt ?? today);
  const [qualifier, setQualifier] = useState<string>(initial?.qualifier ?? '');
  const [error, setError] = useState<string | undefined>();
  if (!def) return null;
  const needsDate = def.maxAgeMonths !== null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let value: FactInput['value'];
    switch (def.kind) {
      case 'set':
        value = members;
        break;
      case 'boolean':
        if (scalar !== 'true' && scalar !== 'false') return setError(t('facts.choose'));
        value = scalar === 'true';
        break;
      case 'enum':
        if (!def.domain.includes(scalar)) return setError(t('facts.choose'));
        value = scalar;
        break;
      case 'date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(scalar) || scalar > today)
          return setError(t('facts.invalidDate'));
        value = scalar;
        break;
      default: {
        const n = Number(scalar.replace(',', '.'));
        const ok =
          scalar.trim() !== '' &&
          Number.isFinite(n) &&
          (def.kind !== 'integer' || Number.isInteger(n)) &&
          (def.minimum === null || n >= def.minimum) &&
          (def.maximum === null || n <= def.maximum);
        if (!ok)
          return setError(
            t('facts.invalidNumber', { min: def.minimum ?? 0, max: def.maximum ?? '' }),
          );
        value = n;
      }
    }
    if (needsDate && (!/^\d{4}-\d{2}-\d{2}$/.test(observedAt) || observedAt > today))
      return setError(t('facts.invalidDate'));
    onSave({
      value,
      ...(def.kind === 'set' && { complete }),
      ...(needsDate && { observedAt }),
      ...(qualifier !== '' && def.qualifiers.includes(qualifier) && { qualifier }),
    });
  };

  return (
    <form
      className="fact-editor stack stack--sm"
      onSubmit={submit}
      aria-label={t('facts.editTitle', { fact: factLabel(t, id) })}
    >
      {def.kind === 'enum' && (
        <div className="field">
          <label className="field__label" htmlFor={`${uid}-v`}>
            {t('facts.value')}
          </label>
          <select
            id={`${uid}-v`}
            className="field__input"
            value={scalar}
            onChange={(e) => setScalar(e.target.value)}
          >
            <option value="">{t('facts.choose')}</option>
            {def.domain.map((v) => (
              <option key={v} value={v}>
                {enumLabel(t, v)}
              </option>
            ))}
          </select>
        </div>
      )}
      {def.kind === 'boolean' && (
        <fieldset className="segmented">
          <legend className="field__label">{t('facts.value')}</legend>
          <div className="segmented__options">
            {(['true', 'false'] as const).map((v) => (
              <label key={v} className="segmented__option">
                <input
                  type="radio"
                  name={`${uid}-b`}
                  value={v}
                  checked={scalar === v}
                  onChange={() => setScalar(v)}
                />
                <span>{t(v === 'true' ? 'facts.yes' : 'facts.no')}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {(def.kind === 'integer' || def.kind === 'number') && (
        <TextField
          label={`${t('facts.value')}${def.unit && def.unit !== 'years' && def.unit !== 'lines' ? ` (${def.unit})` : ''}`}
          inputMode="decimal"
          value={scalar}
          onChange={(e) => setScalar(e.target.value)}
          error={error}
        />
      )}
      {def.kind === 'date' && (
        <TextField
          label={t('facts.date')}
          type="date"
          max={today}
          value={scalar}
          onChange={(e) => setScalar(e.target.value)}
          error={error}
        />
      )}
      {def.kind === 'set' && (
        <fieldset className="stack stack--sm set-editor">
          <legend className="field__label">{factLabel(t, id)}</legend>
          <div className="grid set-editor__grid">
            {def.domain.map((m) => (
              <label key={m} className="check">
                <input
                  type="checkbox"
                  checked={members.includes(m)}
                  onChange={(e) =>
                    setMembers((xs) => (e.target.checked ? [...xs, m] : xs.filter((x) => x !== m)))
                  }
                />
                <span>{enumLabel(t, m)}</span>
              </label>
            ))}
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={complete}
              onChange={(e) => setComplete(e.target.checked)}
            />
            <span>{t('facts.listComplete')}</span>
          </label>
          <p className="fine-print">{t('facts.listCompleteHint')}</p>
        </fieldset>
      )}
      {def.qualifiers.length > 0 && (
        <div className="field">
          <label className="field__label" htmlFor={`${uid}-q`}>
            {t('facts.qualifier')}
          </label>
          <select
            id={`${uid}-q`}
            className="field__input"
            value={qualifier}
            onChange={(e) => setQualifier(e.target.value)}
          >
            <option value="">—</option>
            {def.qualifiers.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        </div>
      )}
      {needsDate && (
        <TextField
          label={t('facts.measuredOn')}
          type="date"
          max={today}
          value={observedAt}
          onChange={(e) => setObservedAt(e.target.value)}
        />
      )}
      {error && def.kind !== 'integer' && def.kind !== 'number' && def.kind !== 'date' && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <div className="cluster cluster--sm">
        <Button type="submit">{saveLabel ?? t('common.save')}</Button>
        <Button variant="ghost" onClick={onCancel}>
          {cancelLabel ?? t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
