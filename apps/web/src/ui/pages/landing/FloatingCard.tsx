import { Icon, type IconName } from '../../components';
import { cn } from '../../lib/utils';

/** A small frosted card that floats beside the hero phone. Decorative (its parent is an image). */
export function FloatingCard({
  icon,
  title,
  note,
  className,
}: {
  icon: IconName;
  title: string;
  note?: string;
  className?: string;
}) {
  return (
    <div className={cn('float-card', className)}>
      <span className="icon-tile size-9 rounded-sm">
        <Icon name={icon} />
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="font-bold">{title}</span>
        {note && <span className="text-muted">{note}</span>}
      </span>
    </div>
  );
}
