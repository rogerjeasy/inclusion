import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../components';
import { cn } from '../../lib/utils';

/** A glass tile on the night sky: a live sketch, then number, icon, title and one sentence. */
export function FeatureTile({
  index,
  icon,
  title,
  body,
  visual,
  className,
}: {
  index: number;
  icon: IconName;
  title: string;
  body: string;
  visual: ReactNode;
  className?: string;
}) {
  return (
    <li className={cn('tile3 reveal', className)}>
      <span className="tile3__num" aria-hidden="true">
        {String(index).padStart(2, '0')}
      </span>
      <div className="tile3__visual" aria-hidden="true">
        {visual}
      </div>
      <div className="tile3__text">
        <span className="tile3__icon">
          <Icon name={icon} />
        </span>
        <h3 className="tile3__title">{title}</h3>
        <p className="tile3__body">{body}</p>
      </div>
    </li>
  );
}
