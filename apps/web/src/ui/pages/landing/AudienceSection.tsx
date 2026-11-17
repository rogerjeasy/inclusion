import { useState } from 'react';
import { useT } from '../../../application';
import { Icon, SectionHeading } from '../../components';
import { PATHS } from '../../routing/paths';
import { MoreLink } from './MoreLink';
import { PEOPLE, PERSONA_POINTS } from './people';
import { Section } from './Section';

/**
 * Four people, one stage: choosing a name (hover, focus or tap) brings that person's card
 * forward with what Inclusion does for them.
 */
export function AudienceSection({ teaser = false }: { teaser?: boolean }) {
  const t = useT();
  const [active, setActive] = useState(0);
  const person = PEOPLE[active];
  return (
    <Section labelledBy="audience-title" className="people3">
      <div className="people3__grid">
        <div className="people3__left">
          <SectionHeading
            id="audience-title"
            align="start"
            eyebrow={t('landing.audience.eyebrow')}
            title={t('landing.audience.title')}
          />
          <div className="people3__names" role="group" aria-label={t('home3.audiencePick')}>
            {PEOPLE.map((p, i) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={i === active}
                className={`people3__name person--${p.key}`}
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
              >
                <span className="people3__name-icon">
                  <Icon name={p.icon} />
                </span>
                <span className="people3__name-text">{t(p.title)}</span>
                <Icon name="arrow-right" className="people3__name-go" />
              </button>
            ))}
          </div>
        </div>
        <div className="people3__stage" aria-live="polite">
          {person && (
            <article key={person.key} className={`people3__card person--${person.key}`}>
              <span className="people3__orb" aria-hidden="true">
                <Icon name={person.icon} />
              </span>
              <h3 className="people3__title">{t(person.title)}</h3>
              <p className="people3__body">{t(person.body)}</p>
              <ul className="people3__points">
                {PERSONA_POINTS[person.key].map((k) => (
                  <li key={k}>
                    <span className="persona__tick">
                      <Icon name="check" />
                    </span>
                    {t(k)}
                  </li>
                ))}
              </ul>
              {teaser && <MoreLink to={PATHS.audience} label={t('home2.audienceMore')} />}
            </article>
          )}
        </div>
      </div>
    </Section>
  );
}
