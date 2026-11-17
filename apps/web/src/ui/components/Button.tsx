import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'glass';

interface Look {
  variant?: ButtonVariant | undefined;
  block?: boolean | undefined;
  size?: 'md' | 'lg' | undefined;
}

/** Shared by Button and ButtonLink, so both always look the same. */
export const buttonClass = (
  { variant = 'primary', block = false, size = 'md' }: Look,
  extra = '',
): string =>
  ['btn', `btn--${variant}`, block && 'btn--block', size === 'lg' && 'btn--lg', extra]
    .filter(Boolean)
    .join(' ');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Look {
  busy?: boolean;
}

export function Button({
  variant,
  block,
  size,
  busy = false,
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={buttonClass({ variant, block, size }, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    />
  );
}

export function ButtonLink({ variant, block, size, className, ...rest }: LinkProps & Look) {
  return <Link {...rest} className={buttonClass({ variant, block, size }, className)} />;
}
