import { useId, type InputHTMLAttributes } from 'react';
import { Icon } from './Icon';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  error?: string | undefined;
  /** Large, spaced digits for one-time codes. */
  code?: boolean;
}

/** A labelled input with an accessible error message. */
export function TextField({ label, error, code = false, ...input }: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        {...input}
        id={id}
        className={code ? 'field__input field__input--code' : 'field__input'}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error && (
        <span id={errorId} className="field__error">
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}
