import { Icon, type IconName } from './Icon';

/** One numbered step: an icon, a title and a sentence. Numbering comes from the parent list. */
export function StepCard({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <li className="card feature step reveal">
      <div className="step__top">
        <span className="icon-tile">
          <Icon name={icon} className="icon--lg" />
        </span>
        <span className="step__num" aria-hidden="true" />
      </div>
      <h3>{title}</h3>
      <p className="muted">{body}</p>
    </li>
  );
}
