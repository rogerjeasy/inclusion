import { isActive, useSession, useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { DemoButton } from '../DemoButton';
import { Icon } from '../Icon';

/**
 * The ways in, offered on every public page: sign in and start a demo. Someone who already has a
 * session (an account or a demo) gets a way back to their workspace instead.
 */
export function HeaderActions({ block = false }: { block?: boolean }) {
  const t = useT();
  const session = useSession();
  if (isActive(session)) {
    return (
      <ButtonLink to={PATHS.dashboard} variant="primary" block={block}>
        {t('site.openDashboard')}
        <Icon name="arrow-right" className="icon--end" />
      </ButtonLink>
    );
  }
  return (
    <>
      <ButtonLink to={PATHS.signIn} variant={block ? 'secondary' : 'ghost'} block={block}>
        {t('auth.signInLink')}
      </ButtonLink>
      <DemoButton label="nav.startDemo" variant="primary" block={block} />
    </>
  );
}
