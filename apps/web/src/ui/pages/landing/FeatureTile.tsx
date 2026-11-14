import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../components';
import { cn } from '../../lib/utils';

/** A bento tile: icon, title, sentence, and a small illustration of the feature. */
export function FeatureTile({
  icon,
  title,
  body,
  visual,
  className,
}: {
  icon: IconName;
  title: string;
  body: string;
  visual: ReactNode;
  className?: string;
}) {
  return (
    <li className={cn('card feature reveal flex flex-col gap-4', className)}>
      <div className="feature-visual" aria-hidden="true">
        {visual}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="flex items-center gap-3 text-xl">
          <span className="icon-tile size-10 rounded-sm">
            <Icon name={icon} className="size-5" />
          </span>
          {title}
        </h3>
        <p className="muted">{body}</p>
      </div>
    </li>
  );
}
