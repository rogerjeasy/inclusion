// Today's check-in: a PRO-CTCAE tap scale (the first attribute of each symptom; the others open once
// it is above "none"), an optional temperature and weight, and optional words read on this device.
// Items read from the words are shown with their quotes and saved only after the person keeps them.
import { useState, type FormEvent } from 'react';
import {
  celsiusToFahrenheit,
  cleanTemperature,
  cleanWeight,
  fahrenheitToCelsius,
  kgToPounds,
  poundsToKg,
  MAX_PULSE_TEXT,
  ROSA_DEMO_TEXT,
  SYMPTOM_ATTRIBUTES,
  SYMPTOMS,
  usePreferences,
  usePulse,
  type Attribute,
  type CheckIn,
  type CheckInDraft,
  type MessageKey,
  type PulseItem,
  type Ratings,
  type ReadTextError,
  type SymptomId,
  type TextReading,
} from '../../../application';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { formatNumber } from '../../lib/format';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';

const LEVELS = [0, 1, 2, 3, 4] as const;
type Unit = 'C' | 'F';
type WeightUnit = 'kg' | 'lb';
type Mutable = Partial<Record<SymptomId, Partial<Record<Attribute, number>>>>;

export const levelKey = (a: Attribute, v: number): MessageKey =>
  `pulse.scale.${a}${v}` as MessageKey;

function ScaleRow({
  symptom,
  attribute,
  value,
  onChange,
}: {
  symptom: SymptomId;
  attribute: Attribute;
  value: number;
  onChange: (v: number) => void;
}) {
  const { t } = usePreferences();
  const name = `pulse-${symptom}-${attribute}`;
  return (
    <fieldset className="segmented pulse-scale">
      <legend className="fine-print">{t(`pulse.attributes.${attribute}`)}</legend>
      <div className="segmented__options">
        {LEVELS.map((v) => (
          <label key={v} className="segmented__option">
            <input
              type="radio"
              name={name}
              checked={value === v}
              onChange={() => onChange(v)}
              aria-label={`${t(`pulse.symptoms.${symptom}`)}: ${t(levelKey(attribute, v))}`}
            />
            <span>{t(levelKey(attribute, v))}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ReadingBox({
  reading,
  onUse,
  onDiscard,
}: {
  reading: TextReading;
  onUse: (items: PulseItem[], celsius: number | null) => void;
  onDiscard: () => void;
}) {
  const { t, language } = usePreferences();
  const [keep, setKeep] = useState<readonly boolean[]>(() => reading.items.map(() => true));
  const [keepTemp, setKeepTemp] = useState(reading.temperature !== null);
  return (
    <div className="confirm-box stack stack--sm" aria-live="polite">
      <h3 className="title-md">{t('pulse.reading.title')}</h3>
      <p className="fine-print muted">{t('pulse.reading.lede')}</p>
      <ul className="stack stack--sm">
        {reading.items.map((i, n) => (
          <li key={`${i.symptom}:${i.attribute}`}>
            <label className="check">
              <input
                type="checkbox"
                checked={keep[n] ?? false}
                onChange={(e) => setKeep((k) => k.map((x, j) => (j === n ? e.target.checked : x)))}
              />
              <span className="stack stack--sm">
                <strong>
                  {t('pulse.reading.item', {
                    symptom: t(`pulse.symptoms.${i.symptom}`),
                    level: t(levelKey(i.attribute, i.value)),
                  })}
                </strong>
                <span className="fine-print muted">
                  {t('pulse.reading.from', { quote: i.quote })}
                </span>
              </span>
            </label>
          </li>
        ))}
        {reading.temperature && (
          <li>
            <label className="check">
              <input
                type="checkbox"
                checked={keepTemp}
                onChange={(e) => setKeepTemp(e.target.checked)}
              />
              <span className="stack stack--sm">
                <strong>
                  {t('pulse.reading.temperature', {
                    value: `${formatNumber(language, reading.temperature.celsius)} °C`,
                  })}
                </strong>
                <span className="fine-print muted">
                  {t('pulse.reading.from', { quote: reading.temperature.quote })}
                </span>
              </span>
            </label>
          </li>
        )}
      </ul>
      {reading.rejected > 0 && (
        <p className="fine-print muted">
          {t('pulse.reading.dropped', { count: reading.rejected })}
        </p>
      )}
      <p className="fine-print muted cluster cluster--sm">
        <Icon name="device" />
        {t(reading.model ? 'pulse.reading.onDevice' : 'pulse.reading.ruleOnly')}
      </p>
      <div className="cluster cluster--sm">
        <Button
          onClick={() =>
            onUse(
              reading.items.filter((_, n) => keep[n]),
              keepTemp && reading.temperature ? reading.temperature.celsius : null,
            )
          }
        >
          {t('pulse.reading.use')}
        </Button>
        <Button variant="ghost" onClick={onDiscard}>
          {t('pulse.reading.discard')}
        </Button>
      </div>
    </div>
  );
}

export function CheckInForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial: CheckIn | undefined;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const { t, language } = usePreferences();
  const { actions, modelReady, isDemo } = usePulse();
  const [ratings, setRatings] = useState<Mutable>(() => {
    const out: Mutable = {};
    for (const [s, r] of Object.entries(initial?.ratings ?? {})) out[s as SymptomId] = { ...r };
    return out;
  });
  const [unit, setUnit] = useState<Unit>(language === 'en' ? 'F' : 'C');
  const [temp, setTemp] = useState(() =>
    initial?.temperatureC === undefined
      ? ''
      : String(
          language === 'en' ? celsiusToFahrenheit(initial.temperatureC) : initial.temperatureC,
        ),
  );
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(language === 'en' ? 'lb' : 'kg');
  const [weight, setWeight] = useState(() =>
    initial?.weightKg === undefined
      ? ''
      : String(language === 'en' ? kgToPounds(initial.weightKg) : initial.weightKg),
  );
  const [weightError, setWeightError] = useState(false);
  const [note, setNote] = useState(initial?.note ?? '');
  const [items, setItems] = useState<readonly PulseItem[]>(initial?.items ?? []);
  const [reading, setReading] = useState<TextReading | ReadTextError | null>(null);
  const [tempError, setTempError] = useState(false);
  const { run, busy } = useAsyncAction();

  const set = (s: SymptomId, a: Attribute, v: number) =>
    setRatings((r) => ({ ...r, [s]: { ...r[s], [a]: v } }));

  const celsius = (): number | null | 'INVALID' => {
    const raw = temp.trim().replace(',', '.');
    if (raw === '') return null;
    const n = Number(raw);
    const c = Number.isFinite(n)
      ? cleanTemperature(unit === 'F' ? fahrenheitToCelsius(n) : n)
      : null;
    return c ?? 'INVALID';
  };

  const kilograms = (): number | null | 'INVALID' => {
    const raw = weight.trim().replace(',', '.');
    if (raw === '') return null;
    const n = Number(raw);
    const kg = Number.isFinite(n) ? cleanWeight(weightUnit === 'lb' ? poundsToKg(n) : n) : null;
    return kg ?? 'INVALID';
  };

  const read = async () => {
    setReading(null);
    await run(async () => setReading(await actions.readText(note)));
  };

  const use = (kept: PulseItem[], c: number | null) => {
    setItems((xs) => [
      ...xs.filter(
        (x) => !kept.some((k) => k.symptom === x.symptom && k.attribute === x.attribute),
      ),
      ...kept,
    ]);
    for (const i of kept)
      setRatings((r) => ({
        ...r,
        [i.symptom]: {
          ...r[i.symptom],
          [i.attribute]: Math.max(r[i.symptom]?.[i.attribute] ?? 0, i.value),
        },
      }));
    if (c !== null) {
      setUnit('C');
      setTemp(String(c));
    }
    setReading(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = celsius();
    const kg = kilograms();
    setTempError(c === 'INVALID');
    setWeightError(kg === 'INVALID');
    if (c === 'INVALID' || kg === 'INVALID') return;
    const draft: CheckInDraft = {
      ratings: ratings as Ratings,
      ...(c !== null && { temperatureC: c }),
      ...(kg !== null && { weightKg: kg }),
      ...(note.trim() !== '' && { note: note.trim() }),
      ...(items.length > 0 && { items }),
    };
    actions.save(draft);
    onSaved();
  };

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="pulse-form-title">
      <div className="stack stack--sm">
        <h2 id="pulse-form-title" className="title-lg">
          {t('pulse.form.title')}
        </h2>
        <p className="muted">{t('pulse.form.lede')}</p>
      </div>

      <div className="stack stack--sm">
        {SYMPTOMS.map((s) => {
          const [first, ...more] = SYMPTOM_ATTRIBUTES[s];
          if (!first) return null;
          const v = ratings[s]?.[first] ?? 0;
          const open = more.length > 0 && Math.max(v, ...more.map((a) => ratings[s]?.[a] ?? 0)) > 0;
          return (
            <fieldset key={s} className="pulse-symptom stack stack--sm">
              <legend>{t(`pulse.symptoms.${s}`)}</legend>
              <ScaleRow
                symptom={s}
                attribute={first}
                value={v}
                onChange={(x) => set(s, first, x)}
              />
              {open &&
                more.map((a) => (
                  <ScaleRow
                    key={a}
                    symptom={s}
                    attribute={a}
                    value={ratings[s]?.[a] ?? 0}
                    onChange={(x) => set(s, a, x)}
                  />
                ))}
            </fieldset>
          );
        })}
      </div>

      <div className="stack stack--sm">
        <div className="pulse-temp">
          <div className="field">
            <label className="field__label" htmlFor="pulse-temp">
              <Icon name="thermometer" /> {t('pulse.form.temperature')}
            </label>
            <input
              id="pulse-temp"
              className="field__input"
              inputMode="decimal"
              value={temp}
              aria-invalid={tempError}
              aria-describedby="pulse-temp-hint"
              onChange={(e) => setTemp(e.target.value)}
            />
          </div>
          <fieldset className="segmented">
            <legend className="visually-hidden">{t('pulse.form.unit')}</legend>
            <div className="segmented__options">
              {(['C', 'F'] as const).map((u) => (
                <label key={u} className="segmented__option">
                  <input
                    type="radio"
                    name="pulse-unit"
                    checked={unit === u}
                    onChange={() => setUnit(u)}
                  />
                  <span>{t(u === 'C' ? 'pulse.form.unitC' : 'pulse.form.unitF')}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p id="pulse-temp-hint" className="fine-print muted">
          {t('pulse.form.temperatureHint')}
        </p>
        {tempError && <Alert tone="error">{t('pulse.form.temperatureInvalid')}</Alert>}
      </div>

      <div className="stack stack--sm">
        <div className="pulse-temp">
          <div className="field">
            <label className="field__label" htmlFor="pulse-weight">
              {t('pulse.form.weight')}
            </label>
            <input
              id="pulse-weight"
              className="field__input"
              inputMode="decimal"
              value={weight}
              aria-invalid={weightError}
              aria-describedby="pulse-weight-hint"
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
          <fieldset className="segmented">
            <legend className="visually-hidden">{t('pulse.form.unit')}</legend>
            <div className="segmented__options">
              {(['kg', 'lb'] as const).map((u) => (
                <label key={u} className="segmented__option">
                  <input
                    type="radio"
                    name="pulse-weight-unit"
                    checked={weightUnit === u}
                    onChange={() => setWeightUnit(u)}
                  />
                  <span>{t(u === 'kg' ? 'pulse.form.unitKg' : 'pulse.form.unitLb')}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p id="pulse-weight-hint" className="fine-print muted">
          {t('pulse.form.weightHint')}
        </p>
        {weightError && <Alert tone="error">{t('pulse.form.weightInvalid')}</Alert>}
      </div>

      <div className="stack stack--sm own-words">
        <div className="field">
          <label className="field__label" htmlFor="pulse-note">
            {t('pulse.form.ownWords')}
          </label>
          <textarea
            id="pulse-note"
            className="field__input field__textarea"
            rows={3}
            maxLength={MAX_PULSE_TEXT}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="fine-print muted">{t('pulse.form.ownWordsHint')}</p>
        </div>
        {!modelReady && <p className="fine-print muted">{t('pulse.form.noModel')}</p>}
        <div className="cluster cluster--sm">
          <Button
            type="button"
            variant="secondary"
            busy={busy}
            disabled={note.trim() === ''}
            onClick={() => void read()}
          >
            <Icon name="device" />
            {t('pulse.form.read')}
          </Button>
          {isDemo && (
            <Button type="button" variant="ghost" onClick={() => setNote(ROSA_DEMO_TEXT)}>
              {t('pulse.form.demoWords')}
            </Button>
          )}
        </div>
        {(reading === 'NOTHING_FOUND' || reading === 'EMPTY') && (
          <Alert>{t('pulse.reading.nothing')}</Alert>
        )}
        {reading && typeof reading === 'object' && (
          <ReadingBox reading={reading} onUse={use} onDiscard={() => setReading(null)} />
        )}
      </div>

      <div className="cluster cluster--sm">
        <Button type="submit" size="lg">
          {t('pulse.form.save')}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('pulse.form.cancel')}
          </Button>
        )}
      </div>
    </form>
  );
}
