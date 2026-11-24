import {
  LEGAL_OPERATOR,
  LEGAL_UPDATED,
  operatorIncomplete,
  usePreferences,
  useT,
  type MessageKey,
} from '../../../application';
import { Alert } from '../../components';
import { formatDate } from '../../lib/format';
import { PRIVACY_SECTIONS, TERMS_SECTIONS, type LegalSection } from './legalContent';
import { SitePage } from './SitePage';

/** The operator's details from LEGAL_OPERATOR; a missing one says so instead of staying blank. */
function OperatorDetails({ show }: { show: 'all' | 'law' }) {
  const t = useT();
  const o = LEGAL_OPERATOR;
  const rows: readonly (readonly [MessageKey, string | null, boolean])[] =
    show === 'law'
      ? [['legal.operatorLaw', o.governingLaw, false]]
      : [
          ['legal.operatorName', o.name, false],
          ['legal.operatorAddress', o.address, false],
          ['legal.operatorEmail', o.email, true],
          ['legal.operatorLaw', o.governingLaw, false],
        ];
  return (
    <dl className="legal-facts" aria-label={t('legal.operatorTitle')}>
      {rows.map(([label, value, isEmail]) => (
        <div key={label} className="legal-facts__item">
          <dt>{t(label)}</dt>
          <dd>
            {value === null || value.trim() === '' ? (
              <span className="muted">{t('legal.notSet')}</span>
            ) : isEmail ? (
              <a href={`mailto:${value}`}>{value}</a>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A long legal page: the date, a draft notice while operator details are missing, contents, sections. */
function LegalPage({
  copy,
  sections,
}: {
  copy: 'privacyPolicy' | 'terms';
  sections: readonly LegalSection[];
}) {
  const { t, language } = usePreferences();
  const anchor = (id: string) => `${copy}-${id}`;
  const tocId = `${copy}-contents`;
  return (
    <SitePage copy={copy}>
      <div className="section">
        <div className="container legal-doc stack stack--lg">
          <p className="fine-print">
            {t('legal.updated', {
              date: formatDate(language, LEGAL_UPDATED, {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            })}
          </p>
          {operatorIncomplete() && (
            <Alert>
              <strong>{t('legal.draftTitle')}</strong> {t('legal.draftBody')}
            </Alert>
          )}
          <nav aria-labelledby={tocId} className="card stack stack--sm">
            <h2 id={tocId} className="title-lg">
              {t('legal.contentsLabel')}
            </h2>
            <ol className="numbered legal-toc">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${anchor(s.id)}`}>{t(s.title)}</a>
                </li>
              ))}
            </ol>
          </nav>
          {sections.map((s) => (
            <section
              key={s.id}
              id={anchor(s.id)}
              aria-labelledby={`${anchor(s.id)}-title`}
              className="card stack stack--sm legal-doc__section"
            >
              <h2 id={`${anchor(s.id)}-title`} className="title-lg">
                {t(s.title)}
              </h2>
              {s.paragraphs?.map((p) => (
                <p key={p}>{t(p)}</p>
              ))}
              {s.items && (
                <ul className="bullets">
                  {s.items.map((i) => (
                    <li key={i}>{t(i)}</li>
                  ))}
                </ul>
              )}
              {s.operator && <OperatorDetails show={s.operator} />}
            </section>
          ))}
        </div>
      </div>
    </SitePage>
  );
}

/** /privacy-policy: public, no session needed. */
export function PrivacyPolicyPage() {
  return <LegalPage copy="privacyPolicy" sections={PRIVACY_SECTIONS} />;
}

/** /terms: public, no session needed. */
export function TermsPage() {
  return <LegalPage copy="terms" sections={TERMS_SECTIONS} />;
}
