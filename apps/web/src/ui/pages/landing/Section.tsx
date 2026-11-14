import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** A full-width home-page section with the standard rhythm; its content sits in a container. */
export function Section({
  id,
  labelledBy,
  className,
  children,
}: {
  id?: string;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn('section', className)}>
      <div className="container flex flex-col gap-12">{children}</div>
    </section>
  );
}
