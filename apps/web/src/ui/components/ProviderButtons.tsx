import type { SignInProvider } from '../../application';
import { Button } from './Button';

const LABELS: Record<SignInProvider, string> = {
  google: 'Continue with Google',
  apple: 'Continue with Apple',
};

/** Google and Apple sign-in. Apple is always offered next to Google (App Store guideline 4.8). */
export function ProviderButtons({
  busy,
  onSelect,
}: {
  busy: boolean;
  onSelect: (p: SignInProvider) => void;
}) {
  return (
    <div className="stack stack--sm">
      {(Object.keys(LABELS) as SignInProvider[]).map((provider) => (
        <Button
          key={provider}
          variant="secondary"
          block
          disabled={busy}
          onClick={() => onSelect(provider)}
        >
          {LABELS[provider]}
        </Button>
      ))}
    </div>
  );
}
