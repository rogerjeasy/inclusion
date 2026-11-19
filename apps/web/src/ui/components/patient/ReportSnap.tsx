// Report Snap (REC-08) on the Records page: take or choose a photo of one page, read it with the
// on-device model, and see each fact with the phrase it came from marked on the photo. The photo
// stays in this page's memory only: it is never stored or sent.
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  useFeature,
  usePatient,
  usePreferences,
  type SnapError,
  type SnapResult,
} from '../../../application';
import { factLabel, formatFactValue } from '../../lib/facts';
import { formatNumber, pluralOf } from '../../lib/format';
import { PATHS } from '../../routing/paths';
import { Alert } from '../Alert';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { TurnedOff } from '../TurnedOff';

export function ReportSnap() {
  const { t, language } = usePreferences();
  const { actions, isDemo, device } = usePatient();
  const enabled = useFeature('report_snap');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SnapResult | SnapError | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [picked, setPicked] = useState(0);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);

  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setOutcome(null);
    setPicked(0);
    if (photo) URL.revokeObjectURL(photo);
    setPhoto(file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
    try {
      setOutcome(await actions.snapReport(file, file.name));
    } finally {
      setBusy(false);
    }
  };

  const result = outcome !== null && typeof outcome === 'object' ? outcome : null;
  const selected = result?.highlights[picked];

  return (
    <section className="card stack stack--sm" aria-labelledby="photo-title" aria-busy={busy}>
      <h2 id="photo-title" className="title-lg cluster cluster--sm">
        <Icon name="device" />
        {t('records.photoTitle')}
      </h2>
      <p className="muted">{t('records.photoBody')}</p>
      {!enabled ? (
        <TurnedOff />
      ) : (
        <>
          {device.availability !== 'available' && (
            <p className="fine-print">{t('records.photoNeedsModel')}</p>
          )}
          {/* `capture` opens the camera on phones; desktops offer a file. */}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            className="visually-hidden"
            onChange={(e) => void onPhoto(e)}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div>
            <Button
              variant="secondary"
              disabled={isDemo || device.availability !== 'available'}
              busy={busy}
              onClick={() => input.current?.click()}
            >
              <Icon name="upload" />
              {t('records.photoButton')}
            </Button>
          </div>
          {busy && <p role="status">{t('snap.reading')}</p>}
          {typeof outcome === 'string' && (
            <Alert tone={outcome === 'NOTHING_FOUND' ? 'info' : 'error'}>
              {t(`snap.errors.${outcome}`)}
            </Alert>
          )}
          {result && (
            <div className="stack stack--sm">
              <Alert>
                {t(
                  pluralOf(language, result.facts) === 'one'
                    ? 'records.importedOne'
                    : 'records.importedOther',
                  {
                    facts: formatNumber(language, result.facts),
                  },
                )}{' '}
                <Link to={PATHS.facts}>{t('records.reviewNow')}</Link>
              </Alert>
              {photo && (
                <figure className="snap-figure">
                  <div className="snap-figure__frame">
                    <img src={photo} alt={t('snap.photoAlt')} />
                    {result.size && selected?.boxes && (
                      <svg
                        viewBox={`0 0 ${result.size.width} ${result.size.height}`}
                        preserveAspectRatio="none"
                        aria-hidden="true"
                        data-testid="snap-highlight"
                      >
                        {selected.boxes.map((b, i) => (
                          <rect
                            key={i}
                            className="snap-figure__mark"
                            x={b.x - 4}
                            y={b.y - 4}
                            width={b.w + 8}
                            height={b.h + 8}
                            rx={6}
                          />
                        ))}
                      </svg>
                    )}
                  </div>
                  <figcaption className="fine-print muted">
                    {result.size ? t('snap.caption') : t('snap.noDetector')}
                  </figcaption>
                </figure>
              )}
              <ul className="stack stack--sm">
                {result.highlights.map((h, i) => (
                  <li key={`${h.fact}-${i}`} className="cluster cluster--between snap-fact">
                    <span className="stack stack--sm">
                      <strong>
                        {factLabel(t, h.fact)}:{' '}
                        {formatFactValue(t, language, h.fact, { value: h.value })}
                      </strong>
                      <q className="fine-print">{h.quote}</q>
                      {result.size && (
                        <span className="fine-print muted">
                          {h.boxes ? t('snap.found') : t('snap.notPlaced')}
                        </span>
                      )}
                    </span>
                    {result.size && h.boxes && (
                      <Button
                        variant={i === picked ? 'secondary' : 'ghost'}
                        aria-pressed={i === picked}
                        onClick={() => setPicked(i)}
                      >
                        <Icon name="eye" />
                        {t('snap.show')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
