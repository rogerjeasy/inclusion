// "In plain words": the template paragraph (always available), or, when the person asks and a
// device model is ready, sentences the on-device model wrote from the table. Each sentence shows
// the cells it cites; uncited sentences were already dropped by the validator.
import { useEffect, useState } from 'react';
import {
  templateSentences,
  usePatient,
  usePreferences,
  type ComparisonTable,
  type NarrativeSentence,
} from '../../../application';
import { cellAnchor, templateText } from '../../lib/crossroads';
import { Button } from '../Button';
import { Icon } from '../Icon';

type Mode =
  | { kind: 'TEMPLATE'; note: 'NONE' | 'UNAVAILABLE' | 'NOTHING' }
  | { kind: 'DEVICE'; sentences: readonly NarrativeSentence[] };

function Cites({ ids, tableId }: { ids: readonly string[]; tableId: string }) {
  const { t } = usePreferences();
  return (
    <span className="crossroads-cites">
      {ids.map((id) => (
        <a
          key={id}
          href={`#${cellAnchor(tableId, id)}`}
          className="crossroads-cite"
          aria-label={t('crossroads.cite', { id })}
        >
          {id}
        </a>
      ))}
    </span>
  );
}

export function Narrative({ table, tableId }: { table: ComparisonTable; tableId: string }) {
  const { t, language } = usePreferences();
  const { actions, device } = usePatient();
  const [mode, setMode] = useState<Mode>({ kind: 'TEMPLATE', note: 'NONE' });
  const [busy, setBusy] = useState(false);
  // A new table means the old sentences no longer describe it.
  useEffect(() => setMode({ kind: 'TEMPLATE', note: 'NONE' }), [table]);

  const write = async () => {
    setBusy(true);
    try {
      const r = await actions.narrateCrossroads(table, language);
      if (r === 'UNAVAILABLE') setMode({ kind: 'TEMPLATE', note: 'UNAVAILABLE' });
      else if (r.length === 0) setMode({ kind: 'TEMPLATE', note: 'NOTHING' });
      else setMode({ kind: 'DEVICE', sentences: r });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="card stack stack--sm"
      aria-labelledby="crossroads-summary"
      aria-live="polite"
    >
      <h2 id="crossroads-summary" className="title-md">
        {t('crossroads.summaryTitle')}
      </h2>
      {mode.kind === 'DEVICE' ? (
        <>
          <p>
            {mode.sentences.map((s, i) => (
              <span key={i}>
                {s.text} <Cites ids={s.cites} tableId={tableId} />{' '}
              </span>
            ))}
          </p>
          <p className="fine-print muted cluster cluster--sm">
            <Icon name="device" />
            {t('crossroads.summaryDevice')}
          </p>
        </>
      ) : (
        <>
          <p>
            {templateSentences(table).map((s, i) => (
              <span key={i}>
                {templateText(t, language, s)} <Cites ids={s.cites} tableId={tableId} />{' '}
              </span>
            ))}
          </p>
          <p className="fine-print muted">
            {mode.note === 'UNAVAILABLE'
              ? t('crossroads.deviceUnavailable')
              : mode.note === 'NOTHING'
                ? t('crossroads.deviceNothing')
                : t('crossroads.summaryTemplate')}
          </p>
          {device.availability === 'available' && mode.note === 'NONE' && (
            <div>
              <Button variant="secondary" onClick={() => void write()} busy={busy} disabled={busy}>
                <Icon name="sparkles" />
                {t('crossroads.writeOnDevice')}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
