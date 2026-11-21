// One Crossroads path: what happens on it (a standard treatment now, a trial now, a trial from its
// calendar date, or waiting) and what it names. Drugs map to their class with the bundled
// RxNorm-based table, exactly as Door Check does.
import { useId, useState } from 'react';
import {
  factDef,
  resolveTherapyClass,
  searchDrugs,
  usePreferences,
  type CrossroadsPathKind,
  type PathSpec,
} from '../../../application';
import { KIND_KEY } from '../../lib/crossroads';
import { enumLabel } from '../../lib/facts';
import { formatDate } from '../../lib/format';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { TextField } from '../TextField';

const KINDS: readonly CrossroadsPathKind[] = ['THERAPY', 'TRIAL', 'TRIAL_ON_DATE', 'WATCH'];

export function PathEditor({
  letter,
  spec,
  openTrials,
  calendarTrials,
  canRemove,
  onChange,
  onRemove,
}: {
  letter: string;
  spec: PathSpec;
  openTrials: readonly string[];
  calendarTrials: readonly { readonly nctId: string; readonly date: string }[];
  canRemove: boolean;
  onChange: (s: PathSpec) => void;
  onRemove: () => void;
}) {
  const { t, language } = usePreferences();
  const id = useId();
  const [drug, setDrug] = useState(spec.label ?? '');
  const [unknown, setUnknown] = useState(false);
  const classes = factDef('prior_therapy_classes')?.domain ?? [];
  const suggestions = searchDrugs(drug);

  const pickDrug = (text: string) => {
    setDrug(text);
    const found = text.trim() ? resolveTherapyClass({ kind: 'drug', text }) : null;
    setUnknown(text.trim() !== '' && !found);
    if (found) onChange({ kind: 'THERAPY', therapyClass: found.therapyClass, label: found.label });
  };

  return (
    <fieldset className="card stack stack--sm crossroads-path">
      <legend className="crossroads-path__legend">
        <span className="crossroads-letter" aria-hidden="true">
          {letter}
        </span>
        {t('crossroads.pathLabel', { letter })}
      </legend>
      <div className="field">
        <label className="field__label" htmlFor={`${id}-kind`}>
          {t('crossroads.kind')}
        </label>
        <select
          id={`${id}-kind`}
          className="field__input"
          value={spec.kind}
          onChange={(e) => {
            setDrug('');
            setUnknown(false);
            const kind = e.target.value as CrossroadsPathKind;
            const nctId =
              kind === 'TRIAL'
                ? openTrials[0]
                : kind === 'TRIAL_ON_DATE'
                  ? calendarTrials[0]?.nctId
                  : undefined;
            onChange(nctId ? { kind, nctId } : { kind });
          }}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(KIND_KEY[k])}
            </option>
          ))}
        </select>
      </div>

      {spec.kind === 'THERAPY' && (
        <>
          <TextField
            label={t('crossroads.drug')}
            placeholder={t('crossroads.drugHint')}
            list={`${id}-drugs`}
            value={drug}
            onChange={(e) => pickDrug(e.target.value)}
            autoComplete="off"
          />
          <datalist id={`${id}-drugs`}>
            {suggestions
              .flatMap((d) => [d.name, ...d.aliases.slice(0, 1)])
              .map((name) => (
                <option key={name} value={name} />
              ))}
          </datalist>
          {unknown && <p className="fine-print">{t('crossroads.unknownDrug')}</p>}
          <div className="field">
            <label className="field__label" htmlFor={`${id}-class`}>
              {t('crossroads.orClass')}
            </label>
            <select
              id={`${id}-class`}
              className="field__input"
              value={spec.therapyClass ?? ''}
              onChange={(e) => {
                setDrug('');
                setUnknown(false);
                onChange(
                  e.target.value
                    ? { kind: 'THERAPY', therapyClass: e.target.value }
                    : { kind: 'THERAPY' },
                );
              }}
            >
              <option value="">{t('facts.choose')}</option>
              {classes.map((c) => (
                <option key={c} value={c}>
                  {enumLabel(t, c)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {spec.kind === 'TRIAL' &&
        (openTrials.length === 0 ? (
          <p className="fine-print">{t('crossroads.noTrials')}</p>
        ) : (
          <div className="field">
            <label className="field__label" htmlFor={`${id}-trial`}>
              {t('crossroads.trial')}
            </label>
            <select
              id={`${id}-trial`}
              className="field__input"
              value={spec.nctId ?? ''}
              onChange={(e) => onChange({ kind: 'TRIAL', nctId: e.target.value })}
            >
              {openTrials.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        ))}

      {spec.kind === 'TRIAL_ON_DATE' &&
        (calendarTrials.length === 0 ? (
          <p className="fine-print">{t('crossroads.noDates')}</p>
        ) : (
          <div className="field">
            <label className="field__label" htmlFor={`${id}-dated`}>
              {t('crossroads.trialOnDate')}
            </label>
            <select
              id={`${id}-dated`}
              className="field__input"
              value={spec.nctId ?? ''}
              onChange={(e) => onChange({ kind: 'TRIAL_ON_DATE', nctId: e.target.value })}
            >
              {calendarTrials.map((c) => (
                <option key={c.nctId} value={c.nctId}>
                  {t('crossroads.dateOption', {
                    nctId: c.nctId,
                    date: formatDate(language, c.date, {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    }),
                  })}
                </option>
              ))}
            </select>
          </div>
        ))}

      {canRemove && (
        <div>
          <Button variant="ghost" onClick={onRemove}>
            <Icon name="trash" />
            {t('crossroads.removePath', { letter })}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
