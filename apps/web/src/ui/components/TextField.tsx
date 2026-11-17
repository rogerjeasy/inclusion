import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useT } from '../../application';
import { cn } from '../lib/utils';
import { Icon, type IconName } from './Icon';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string | undefined;
  /** Large, spaced digits for one-time codes. */
  code?: boolean;
  /** A leading icon inside the field. */
  icon?: IconName;
  /** A password the person can show and hide. */
  revealable?: boolean;
  /** Extra content under the field, such as a strength meter. */
  hint?: ReactNode;
}

/** A labelled input with an accessible error message. */
export function TextField({
  label,
  error,
  code = false,
  icon,
  revealable = false,
  hint,
  type,
  ...input
}: TextFieldProps) {
  const t = useT();
  const id = useId();
  const errorId = `${id}-error`;
  const [shown, setShown] = useState(false);
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className={cn('field__control', icon && 'field__control--icon')}>
        {icon && <Icon name={icon} className="field__icon" />}
        <input
          {...input}
          id={id}
          type={revealable && shown ? 'text' : type}
          className={cn(
            'field__input',
            code && 'field__input--code',
            revealable && 'field__input--reveal',
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        {revealable && (
          <button
            type="button"
            className="field__reveal"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? t('signin.hidePassword') : t('signin.showPassword')}
            aria-pressed={shown}
          >
            <Icon name={shown ? 'eye-off' : 'eye'} />
          </button>
        )}
      </div>
      {hint}
      {error && (
        <span id={errorId} className="field__error">
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}
