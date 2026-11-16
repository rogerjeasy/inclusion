// The plain-language glossary (UX-03): every term, searchable in the active language and by the
// English abbreviation printed on reports. Static text, so it works offline.
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { GLOSSARY_TERMS, usePreferences } from '../../application';
import { Icon } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { formatNumber } from '../lib/format';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function GlossaryPage() {
  const { t, language } = usePreferences();
  const { hash } = useLocation();
  const [query, setQuery] = useState('');

  const entries = useMemo(
    () =>
      GLOSSARY_TERMS.map((id) => ({
        id,
        name: t(`glossary.terms.${id}.name`),
        body: t(`glossary.terms.${id}.body`),
      })).sort((a, b) => a.name.localeCompare(b.name, language)),
    [t, language],
  );
  const q = fold(query.trim());
  const shown = q
    ? // The term ID too, so "ECOG" or "washout" finds the term in every language.
      entries.filter((e) => fold(`${e.name} ${e.body} ${e.id}`).includes(q))
    : entries;

  // Opened from a term's "See all words" link: bring that entry into view.
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' });
  }, [hash]);

  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('glossary.eyebrow')}
        title={t('glossary.title')}
        lede={t('glossary.lede')}
      />
      <div className="field glossary-search">
        <label className="field__label" htmlFor="glossary-q">
          {t('glossary.search')}
        </label>
        <input
          id="glossary-q"
          type="search"
          className="field__input"
          placeholder={t('glossary.searchHint')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="fine-print muted" role="status">
        {shown.length === 0
          ? t('glossary.none', { query: query.trim() })
          : t('glossary.count', { count: formatNumber(language, shown.length) })}
      </p>
      <dl className="glossary">
        {shown.map((e) => (
          <div
            key={e.id}
            id={`term-${e.id}`}
            className={`glossary__item card${hash === `#term-${e.id}` ? ' glossary__item--target' : ''}`}
          >
            <dt className="title-md">{e.name}</dt>
            <dd>{e.body}</dd>
          </div>
        ))}
      </dl>
      <p className="cluster cluster--sm fine-print muted">
        <Icon name="info" />
        {t('glossary.note')}
      </p>
    </PatientShell>
  );
}
