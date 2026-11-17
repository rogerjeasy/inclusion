import { useT } from '../../../application';
import { Icon } from '../../components';
import { PEOPLE, PERSONA_POINTS } from './people';

/** One wide row per person: who they are, and three things Inclusion does for them. */
export function PersonaRows() {
  const t = useT();
  return (
    <section aria-label={t('audiencePage.eyebrow')} className="section">
      <ul className="container personas">
        {PEOPLE.map((p, i) => (
          <li key={p.key} className={`persona person--${p.key} reveal`}>
            <div className="persona__intro">
              <span className="persona__index" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="person__icon">
                <Icon name={p.icon} />
              </span>
              <h2 className="persona__title">{t(p.title)}</h2>
              <p className="persona__body">{t(p.body)}</p>
            </div>
            <ul className="persona__points">
              {PERSONA_POINTS[p.key].map((k) => (
                <li key={k}>
                  <span className="persona__tick">
                    <Icon name="check" />
                  </span>
                  {t(k)}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
