import { useT, type MessageKey, type SignInProvider } from '../../application';
import { Button } from './Button';
import { Icon } from './Icon';

const LABELS: Record<SignInProvider, MessageKey> = {
  google: 'auth.google',
  apple: 'auth.apple',
};

/** Google and Apple sign-in. Apple is always offered next to Google (App Store guideline 4.8). */
export function ProviderButtons({
  busy,
  onSelect,
}: {
  busy: boolean;
  onSelect: (p: SignInProvider) => void;
}) {
  const t = useT();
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
          <Icon name={provider} />
          {t(LABELS[provider])}
        </Button>
      ))}
    </div>
  );
}
