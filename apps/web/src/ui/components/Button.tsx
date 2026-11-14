import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

interface Look {
  variant?: ButtonVariant | undefined;
  block?: boolean | undefined;
}

/** Shared by Button and ButtonLink, so both always look the same. */
export const buttonClass = ({ variant = 'primary', block = false }: Look, extra = ''): string =>
  ['btn', `btn--${variant}`, block && 'btn--block', extra].filter(Boolean).join(' ');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Look {
  busy?: boolean;
}

export function Button({
  variant,
  block,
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
      className={buttonClass({ variant, block }, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    />
  );
}

export function ButtonLink({ variant, block, className, ...rest }: LinkProps & Look) {
  return <Link {...rest} className={buttonClass({ variant, block }, className)} />;
}
