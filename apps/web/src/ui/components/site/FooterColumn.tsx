import type { ReactNode } from 'react';

/** A titled column of footer links. */
export function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-sans text-sm font-bold tracking-normal text-text">{title}</h2>
      <ul className="flex list-none flex-col gap-1">{children}</ul>
    </div>
  );
}
