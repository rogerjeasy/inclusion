// "What is a CEA test?" (RBC-06): public medicine, so the question may go to the cloud model
// (PREFER_IN_CLOUD); only the test's public name is ever asked. The badge says which ran: the cloud,
// this device, or the built-in glossary when no model answered. It sits next to the private reading
// of the patient's own result, which is always on this device: both modes on one screen.
import { useState } from 'react';
import { publicTest, useResults, usePreferences, type ExplainOutcome } from '../../../application';
import { tDynamic } from '../../lib/facts';
import { Button } from '../Button';
import { Icon } from '../Icon';

export function TestExplainer({ testId }: { testId: string }) {
  const { t } = usePreferences();
  const { actions } = useResults();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<ExplainOutcome | null>(null);
  const test = publicTest(testId);
  if (!test) return null;

  const ask = async () => {
    setBusy(true);
    try {
      setOut(await actions.explain(testId));
    } finally {
      setBusy(false);
    }
  };

  const kind =
    out?.kind === 'MODEL' ? (out.source === 'IN_CLOUD' ? 'cloud' : 'device') : 'glossary';
  return (
    <div className="stack stack--sm">
      <div>
        <Button variant="ghost" busy={busy} onClick={() => void ask()} aria-expanded={out !== null}>
          <Icon name="ask" />
          {t('inbox.explain.ask', { test: test.abbr })}
        </Button>
      </div>
      {busy && <p className="fine-print">{t('inbox.explain.loading')}</p>}
      {out && (
        <div className="explainer stack stack--sm" aria-live="polite">
          <div className="cluster cluster--sm">
            <span className="title-md">
              {tDynamic(t, `resultsTests.${testId}.name`, test.abbr)}
            </span>
            <span className={`capability capability--${kind === 'glossary' ? 'rules' : kind}`}>
              <Icon name={kind === 'cloud' ? 'cloud' : kind === 'device' ? 'device' : 'book'} />
              <span>{t(`inbox.explain.${kind}`)}</span>
            </span>
          </div>
          <p>{out.kind === 'MODEL' ? out.text : tDynamic(t, `resultsTests.${testId}.body`, '')}</p>
          <p className="fine-print">
            {t('inbox.explain.disclaimer')} {t('inbox.explain.hint')}
          </p>
        </div>
      )}
    </div>
  );
}
