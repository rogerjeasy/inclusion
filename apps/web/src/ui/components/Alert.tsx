import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function Alert({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'error';
  children: ReactNode;
}) {
  return (
    <div className={`alert alert--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon name={tone === 'error' ? 'alert' : 'info'} />
      <div className="alert__body">{children}</div>
    </div>
  );
}
