import { useId, type ReactNode } from 'react';
import { ButtonLink, type ButtonVariant } from './Button';
import { Icon, type IconName } from './Icon';

export interface EmptyStateAction {
  readonly to: string;
  readonly label: string;
  readonly icon: IconName;
  /** The first action is primary, the others secondary, unless set. */
  readonly variant?: ButtonVariant;
}

/**
 * What a screen shows before there is anything to show: an icon, what is missing, why, and the
 * next step. The same card as the dashboard's "Start with your records". With `bare`, no card
 * and no icon, for use inside a card that already has its own heading.
 */
export function EmptyState({
  icon,
  title,
  body,
  actions = [],
  bare = false,
  children,
}: {
  icon: IconName;
  title?: string;
  body: string;
  actions?: readonly EmptyStateAction[];
  bare?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  const buttons = actions.length > 0 && (
    <div className="cluster">
      {actions.map((a, i) => (
        <ButtonLink key={a.to} to={a.to} variant={a.variant ?? (i === 0 ? 'primary' : 'secondary')}>
          <Icon name={a.icon} />
          {a.label}
        </ButtonLink>
      ))}
    </div>
  );
  if (bare) {
    return (
      <div className="stack stack--sm">
        {title && (
          <p>
            <strong>{title}</strong>
          </p>
        )}
        <p className="muted">{body}</p>
        {children}
        {buttons}
      </div>
    );
  }
  return (
    <section
      className="card widget widget--start stack stack--sm"
      {...(title ? { 'aria-labelledby': id } : {})}
    >
      <span className="icon-tile icon-tile--dawn">
        <Icon name={icon} className="icon--lg" />
      </span>
      {title && (
        <h2 id={id} className="title-lg">
          {title}
        </h2>
      )}
      <p className="muted">{body}</p>
      {children}
      {buttons}
    </section>
  );
}
