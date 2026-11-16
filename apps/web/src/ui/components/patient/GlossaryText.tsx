// Text with tappable glossary terms (UX-03). Each known term becomes a button that opens a short,
// plain explanation. Inline buttons are exempt from the 44 px target (WCAG 2.5.8, inline), and the
// explanation is also reachable from the glossary page.
import { Popover } from 'radix-ui';
import { Fragment, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { glossarySegments, useT, type GlossaryTerm } from '../../../application';
import { glossaryPath } from '../../routing/paths';

export function GlossaryTermButton({ term, children }: { term: GlossaryTerm; children: string }) {
  const t = useT();
  const name = t(`glossary.terms.${term}.name`);
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="term" aria-label={t('glossary.open', { term: children })}>
          {children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="term-pop" sideOffset={6} collisionPadding={12}>
          <p className="term-pop__name">{name}</p>
          <p>{t(`glossary.terms.${term}.body`)}</p>
          <Link className="fine-print" to={glossaryPath(term)}>
            {t('glossary.more')}
          </Link>
          <Popover.Arrow className="term-pop__arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Renders `text`, marking the first mention of each glossary term. */
export function GlossaryText({ text }: { text: string }) {
  const segments = useMemo(() => glossarySegments(text), [text]);
  return (
    <>
      {segments.map((s, i) =>
        s.term ? (
          <GlossaryTermButton key={i} term={s.term}>
            {s.text}
          </GlossaryTermButton>
        ) : (
          <Fragment key={i}>{s.text}</Fragment>
        ),
      )}
    </>
  );
}
