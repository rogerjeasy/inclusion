import { useEffect, useRef, useState } from 'react';
import { usePreferences, type MessageKey } from '../../../application';
import { Icon, SectionHeading, type IconName } from '../../components';
import { formatNumber } from '../../lib/format';
import { cn } from '../../lib/utils';
import { PATHS } from '../../routing/paths';
import { MoreLink } from './MoreLink';
import { Section } from './Section';
import { STEP_VISUALS } from './StepVisuals';

const STEPS: readonly { icon: IconName; title: MessageKey; body: MessageKey }[] = [
  { icon: 'cloud', title: 'landing.step1Title', body: 'landing.step1Body' },
  { icon: 'device', title: 'landing.step2Title', body: 'landing.step2Body' },
  { icon: 'people', title: 'landing.step3Title', body: 'landing.step3Body' },
];

/**
 * Scroll-told steps. On wide screens the words scroll past a sticky picture that changes with the
 * step in the middle of the screen; on phones each step carries its own picture.
 */
export function StepsShowcase({ teaser = false }: { teaser?: boolean }) {
  const { t, language } = usePreferences();
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  const ActiveVisual = STEP_VISUALS[active] ?? STEP_VISUALS[0];

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = items.current.indexOf(e.target as HTMLLIElement);
          if (i >= 0) setActive(i);
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    for (const el of items.current) if (el) io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Section labelledBy="steps-title" className="story3">
      <SectionHeading
        id="steps-title"
        eyebrow={t('landing.stepsEyebrow')}
        title={t('home2.stepsTitle')}
        lede={t('landing.stepsLede')}
      />
      <div className="story3__grid">
        <ol className="story3__steps" aria-label={t('home2.stepsTabs')}>
          {STEPS.map((s, i) => {
            const Visual = STEP_VISUALS[i] ?? STEP_VISUALS[0];
            return (
              <li
                key={s.title}
                ref={(el) => {
                  items.current[i] = el;
                }}
                className={cn('story3__step', i === active && 'story3__step--on')}
                aria-current={i === active ? 'step' : undefined}
              >
                <span className="story3__num" aria-hidden="true">
                  {formatNumber(language, i + 1).padStart(2, '0')}
                </span>
                <span className="story3__label">
                  <Icon name={s.icon} />
                  {t('home2.stepLabel', { n: formatNumber(language, i + 1) })}
                </span>
                <h3 className="story3__title">{t(s.title)}</h3>
                <p className="story3__body">{t(s.body)}</p>
                <div className="story3__inline" aria-hidden="true">
                  <Visual />
                </div>
              </li>
            );
          })}
        </ol>
        <div className="story3__sticky" aria-hidden="true">
          <div className="story3__panel">
            {/* Keyed by step, so each picture plays its entrance again when its step arrives. */}
            <div key={active} className="story3__scene">
              <ActiveVisual />
            </div>
          </div>
          <div className="story3__dots">
            {STEPS.map((s, i) => (
              <span key={s.title} className={cn('story3__dot', i <= active && 'story3__dot--on')} />
            ))}
          </div>
        </div>
      </div>
      {teaser && (
        <MoreLink to={PATHS.howItWorks} label={t('site.learnMore')} className="self-center" />
      )}
    </Section>
  );
}
