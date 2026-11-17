import { Link } from 'react-router-dom';
import { Icon } from '../../components';
import { cn } from '../../lib/utils';

/** "Learn more →" to a full page: the home page teases, each page tells the whole story. */
export function MoreLink({
  to,
  label,
  className,
}: {
  to: string;
  label: string;
  className?: string;
}) {
  return (
    <Link to={to} className={cn('more-link', className)}>
      <span>{label}</span>
      <Icon name="arrow-right" className="icon--end" />
    </Link>
  );
}
