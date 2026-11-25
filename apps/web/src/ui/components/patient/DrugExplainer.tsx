// "What is capecitabine?" (Visit Loop): public medicine, so the question may go to the cloud model
// (PREFER_IN_CLOUD); only the drug's public name from the RxNorm table is ever asked. The badge says
// which ran: the cloud, this device, or the built-in glossary for the drug's class when no model
// answered. It sits next to the private reading of the patient's own summary, which is always on
// this device: both modes on one screen, as on the Results page's test explainer.
import { useState } from 'react';
import {
  publicDrug,
  usePreferences,
  useVisitLoop,
  type DrugExplainOutcome,
} from '../../../application';
import { tDynamic } from '../../lib/facts';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function DrugExplainer({ drug }: { drug: string }) {
  const { t } = usePreferences();
  const { actions } = useVisitLoop();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<DrugExplainOutcome | null>(null);
  if (!publicDrug(drug)) return null;

  const ask = async () => {
    setBusy(true);
    try {
      setOut(await actions.explainDrug(drug));
    } finally {
      setBusy(false);
    }
  };

  const kind =
    out?.kind === 'MODEL' ? (out.source === 'IN_CLOUD' ? 'cloud' : 'device') : 'glossary';
  const glossary =
    out?.kind === 'GLOSSARY' && out.therapyClass !== null
      ? tDynamic(t, `visitLoop.drugGlossary.${out.therapyClass}`, t('visitLoop.drugGlossaryNone'))
      : t('visitLoop.drugGlossaryNone');
  return (
    <div className="stack stack--sm">
      <div>
        <Button variant="ghost" busy={busy} onClick={() => void ask()} aria-expanded={out !== null}>
          <Icon name="ask" />
          {t('visitLoop.drugAsk', { drug })}
        </Button>
      </div>
      {busy && <p className="fine-print">{t('inbox.explain.loading')}</p>}
      {out && (
        <div className="explainer stack stack--sm" aria-live="polite">
          <div className="cluster cluster--sm">
            <span className="title-md">{t('visitLoop.drugTitle', { drug })}</span>
            <span className={`capability capability--${kind === 'glossary' ? 'rules' : kind}`}>
              <Icon name={kind === 'cloud' ? 'cloud' : kind === 'device' ? 'device' : 'book'} />
              <span>{t(`inbox.explain.${kind}`)}</span>
            </span>
          </div>
          <p>{out.kind === 'MODEL' ? out.text : glossary}</p>
          <p className="fine-print">
            {t('visitLoop.drugDisclaimer')} {t('visitLoop.drugHint')}
          </p>
        </div>
      )}
    </div>
  );
}
