import { useState } from 'react';
import { useT, type MessageKey } from '../../../application';
import { ButtonLink, DemoButton, Icon, SectionHeading } from '../../components';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../components/ui/accordion';
import { matchesAll } from '../../lib/search';
import { PATHS } from '../../routing/paths';
import { Section } from './Section';

const QUESTIONS: readonly { q: MessageKey; a: MessageKey }[] = [
  { q: 'landing.faq.q1', a: 'landing.faq.a1' },
  { q: 'landing.faq.q2', a: 'landing.faq.a2' },
  { q: 'landing.faq.q3', a: 'landing.faq.a3' },
  { q: 'landing.faq.q4', a: 'landing.faq.a4' },
  { q: 'landing.faq.q5', a: 'landing.faq.a5' },
  { q: 'landing.faq.q6', a: 'landing.faq.a6' },
  { q: 'site.faqMore.q7', a: 'site.faqMore.a7' },
  { q: 'site.faqMore.q8', a: 'site.faqMore.a8' },
  { q: 'site.faqMore.q9', a: 'site.faqMore.a9' },
  { q: 'site.faqMore.q10', a: 'site.faqMore.a10' },
];

/**
 * Questions you can search as you type, beside a help card. The home page lists five until the
 * person searches; a search always covers all ten.
 */
export function FaqSection({ teaser = false }: { teaser?: boolean }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const shown = (teaser && !searching ? QUESTIONS.slice(0, 5) : QUESTIONS).filter(({ q, a }) =>
    matchesAll(`${t(q)} ${t(a)}`, query),
  );
  return (
    <Section labelledBy="faq-title" className="faq3">
      <div className="faq2">
        <div className="faq2__side">
          <SectionHeading
            id="faq-title"
            align="start"
            eyebrow={t('landing.faq.eyebrow')}
            title={t('landing.faq.title')}
          />
          <label className="faq3__search">
            <Icon name="search" />
            <span className="visually-hidden">{t('home3.faqSearch')}</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('home3.faqSearchPlaceholder')}
              maxLength={60}
            />
          </label>
          <div className="faq2__help reveal">
            <span className="faq2__help-icon">
              <Icon name="ask" />
            </span>
            <h3 className="faq2__help-title">{t('home2.faqStillTitle')}</h3>
            <p className="faq2__help-body">{t('home2.faqStillBody')}</p>
            {teaser ? (
              <ButtonLink to={PATHS.faq} variant="glass">
                {t('home2.faqHelp')}
                <Icon name="arrow-right" className="icon--end" />
              </ButtonLink>
            ) : (
              <DemoButton label="footer2.tryDemo" variant="accent" />
            )}
          </div>
        </div>
        <div className="faq3__results">
          {shown.length === 0 ? (
            <p className="faq3__none" role="status">
              <Icon name="search" />
              {t('home3.faqNone', { query: query.trim() })}
            </p>
          ) : (
            <Accordion
              type="single"
              collapsible
              defaultValue={searching ? undefined : 'landing.faq.q1'}
              className="faq2__list"
            >
              {shown.map(({ q, a }) => (
                <AccordionItem key={q} value={q} className="faq2__item">
                  <AccordionTrigger className="faq2__trigger items-start py-5 font-display text-lg font-semibold hover:no-underline">
                    <span className="faq2__num" aria-hidden="true">
                      {String(QUESTIONS.findIndex((x) => x.q === q) + 1).padStart(2, '0')}
                    </span>
                    <span className="faq2__q">{t(q)}</span>
                  </AccordionTrigger>
                  <AccordionContent className="faq2__a text-base">{t(a)}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </div>
      </div>
    </Section>
  );
}
