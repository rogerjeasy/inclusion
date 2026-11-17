import { useEffect, useState } from 'react';
import { useT, type MessageKey } from '../../../application';
import { Icon, SectionHeading } from '../../components';
import { useInView } from '../../hooks/useInView';
import { cn } from '../../lib/utils';
import { Section } from './Section';

type Mode = 'without' | 'with';

const ROWS: readonly { id: 'rules' | 'records' | 'risk'; before: MessageKey; after: MessageKey }[] =
  [
    { id: 'rules', before: 'home2.why1Before', after: 'home2.why1After' },
    { id: 'records', before: 'home2.why2Before', after: 'home2.why2After' },
    { id: 'risk', before: 'home2.why3Before', after: 'home2.why3After' },
  ];

/** Small pictures on each face of a card. Decorative: the words beside them carry the meaning. */
function BeforeArt({ id }: { id: (typeof ROWS)[number]['id'] }) {
  if (id === 'rules')
    return (
      <span className="art art--wall">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} />
        ))}
      </span>
    );
  if (id === 'records')
    return (
      <span className="art art--scatter">
        <Icon name="file" />
        <Icon name="files" />
        <Icon name="file" />
      </span>
    );
  return (
    <span className="art art--risk">
      <Icon name="upload" />
      <span className="art__warn">
        <Icon name="alert" />
      </span>
    </span>
  );
}

function AfterArt({ id }: { id: (typeof ROWS)[number]['id'] }) {
  if (id === 'rules')
    return (
      <span className="art art--checks">
        {[0, 1, 2].map((i) => (
          <span key={i}>
            <Icon name="circle-check" />
            <span />
          </span>
        ))}
      </span>
    );
  if (id === 'records')
    return (
      <span className="art art--device">
        <Icon name="device" />
        <span className="art__badge">
          <Icon name="check" />
        </span>
      </span>
    );
  return (
    <span className="art art--safe">
      <Icon name="shield" />
    </span>
  );
}

/**
 * Today, then with Inclusion: a switch flips three cards. The cards turn on their own the first
 * time the section comes into view; the switch turns them back.
 */
export function WhySection() {
  const t = useT();
  const [mode, setMode] = useState<Mode>('without');
  const [touched, setTouched] = useState(false);
  const { ref, seen } = useInView<HTMLDivElement>(0.4);
  useEffect(() => {
    if (!seen || touched) return;
    const id = window.setTimeout(() => setMode('with'), 900);
    return () => window.clearTimeout(id);
  }, [seen, touched]);
  const choose = (m: Mode) => {
    setTouched(true);
    setMode(m);
  };

  return (
    <Section labelledBy="why-title" className="why3">
      <SectionHeading
        id="why-title"
        eyebrow={t('home2.whyEyebrow')}
        title={t('home2.whyTitle')}
        lede={t('home2.whyLede')}
      />
      <div ref={ref} className="why3__body">
        <div
          className={cn('switch3', mode === 'with' && 'switch3--with')}
          role="group"
          aria-label={t('home3.whyCompare')}
        >
          <span className="switch3__thumb" aria-hidden="true" />
          <button type="button" aria-pressed={mode === 'without'} onClick={() => choose('without')}>
            {t('home3.whyWithout')}
          </button>
          <button type="button" aria-pressed={mode === 'with'} onClick={() => choose('with')}>
            <Icon name="sparkles" />
            {t('home3.whyWith')}
          </button>
        </div>
        <ul className={cn('flip3', mode === 'with' && 'flip3--with')}>
          {ROWS.map((r) => (
            <li key={r.id} className="flip3__card">
              <div className="flip3__inner">
                <div className="flip3__face flip3__face--before" aria-hidden={mode === 'with'}>
                  <BeforeArt id={r.id} />
                  <span className="flip3__tag">{t('home2.before')}</span>
                  <p className="flip3__text">{t(r.before)}</p>
                </div>
                <div className="flip3__face flip3__face--after" aria-hidden={mode === 'without'}>
                  <AfterArt id={r.id} />
                  <span className="flip3__tag flip3__tag--after">
                    <Icon name="check" />
                    {t('home2.after')}
                  </span>
                  <p className="flip3__text">{t(r.after)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
