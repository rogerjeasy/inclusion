import type { ReactNode } from 'react';
import { cn } from '../lib/utils';

/** Eyebrow, title and lede for a page section. Centered by default; `id` labels the section. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  lede,
  aside,
  align = 'center',
  tone = 'default',
}: {
  id: string;
  eyebrow: string;
  title: string;
  lede?: string;
  /** Extra content beside the eyebrow, such as a "Sample data" badge. */
  aside?: ReactNode;
  align?: 'center' | 'start';
  tone?: 'default' | 'band';
}) {
  return (
    <header
      className={cn(
        'reveal flex max-w-3xl flex-col gap-4',
        align === 'center' && 'mx-auto items-center text-center',
      )}
    >
      <div className={cn('cluster', align === 'center' && 'justify-center')}>
        <span className="eyebrow">{eyebrow}</span>
        {aside}
      </div>
      <h2 id={id} className={cn('text-2xl', tone === 'band' ? 'text-band-text' : 'text-text')}>
        {title}
      </h2>
      {lede && <p className={cn('lede', tone === 'band' && 'text-band-muted')}>{lede}</p>}
    </header>
  );
}
