import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { ButtonLink } from '../Button';
import { DemoButton } from '../DemoButton';

/** Sign in and start a demo: the two ways in, offered on every public page. */
export function HeaderActions({ block = false }: { block?: boolean }) {
  const t = useT();
  return (
    <>
      <ButtonLink to={PATHS.signIn} variant={block ? 'secondary' : 'ghost'} block={block}>
        {t('auth.signInLink')}
      </ButtonLink>
      <DemoButton label="nav.startDemo" variant="primary" block={block} />
    </>
  );
}
