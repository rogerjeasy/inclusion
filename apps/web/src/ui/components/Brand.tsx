import { Link } from 'react-router-dom';
import { useT } from '../../application';
import { cn } from '../lib/utils';
import { PATHS } from '../routing/paths';

/** The Threshold mark and wordmark. A link home, unless `asLink` is false (e.g. in the footer). */
export function Brand({ asLink = true, className }: { asLink?: boolean; className?: string }) {
  const t = useT();
  const content = (
    <>
      <img src="/icon.svg" alt="" width={36} height={36} />
      {t('app.name')}
    </>
  );
  return asLink ? (
    <Link to={PATHS.home} className={cn('brand', className)}>
      {content}
    </Link>
  ) : (
    <span className={cn('brand', className)}>{content}</span>
  );
}
