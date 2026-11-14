import { useT, type MessageKey } from '../../../application';
import { SectionHeading } from '../../components';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '../../components/ui/accordion';
import { SECTIONS } from '../../routing/paths';
import { Section } from './Section';

const QUESTIONS: readonly { q: MessageKey; a: MessageKey }[] = [
  { q: 'landing.faq.q1', a: 'landing.faq.a1' },
  { q: 'landing.faq.q2', a: 'landing.faq.a2' },
  { q: 'landing.faq.q3', a: 'landing.faq.a3' },
  { q: 'landing.faq.q4', a: 'landing.faq.a4' },
  { q: 'landing.faq.q5', a: 'landing.faq.a5' },
  { q: 'landing.faq.q6', a: 'landing.faq.a6' },
];

export function FaqSection() {
  const t = useT();
  return (
    <Section id={SECTIONS.faq} labelledBy="faq-title" className="section--tint">
      <div className="grid gap-10 md:grid-cols-[1fr_1.4fr]">
        <SectionHeading
          id="faq-title"
          align="start"
          eyebrow={t('landing.faq.eyebrow')}
          title={t('landing.faq.title')}
        />
        <Accordion type="single" collapsible defaultValue="landing.faq.q1" className="faq">
          {QUESTIONS.map(({ q, a }) => (
            <AccordionItem key={q} value={q} className="faq__item">
              <AccordionTrigger className="faq__trigger py-4 font-display text-lg font-semibold hover:no-underline">
                {t(q)}
              </AccordionTrigger>
              <AccordionContent className="pb-5 text-base text-muted">{t(a)}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Section>
  );
}
