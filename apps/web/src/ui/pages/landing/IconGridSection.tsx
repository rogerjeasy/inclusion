import { useT, type MessageKey } from '../../../application';
import { Icon, SectionHeading, type IconName } from '../../components';
import { Section } from './Section';

export interface IconGridItem {
  readonly icon: IconName;
  readonly title: MessageKey;
  readonly body: MessageKey;
}

/** A titled grid of icon cards: more features, security principles. */
export function IconGridSection({
  id,
  eyebrow,
  title,
  items,
  tint = false,
}: {
  id: string;
  eyebrow: MessageKey;
  title: MessageKey;
  items: readonly IconGridItem[];
  tint?: boolean;
}) {
  const t = useT();
  return (
    <Section labelledBy={id} {...(tint ? { className: 'section--tint' } : {})}>
      <SectionHeading id={id} eyebrow={t(eyebrow)} title={t(title)} />
      <ul className="grid icon-grid [--grid-min:15rem]">
        {items.map((i) => (
          <li key={i.title} className="card feature icon-card reveal">
            <span className="icon-tile">
              <Icon name={i.icon} className="icon--lg" />
            </span>
            <h3 className="text-lg">{t(i.title)}</h3>
            <p className="muted">{t(i.body)}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
