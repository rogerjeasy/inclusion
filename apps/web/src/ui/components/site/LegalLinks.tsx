import { Link } from 'react-router-dom';
import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';

/** The privacy policy and terms of use, linked from the footer and every sign-in or demo door. */
export function LegalLinks({ landmark = true }: { landmark?: boolean }) {
  const t = useT();
  const list = (
    <ul className="legal-links">
      <li>
        <Link to={PATHS.privacyPolicy}>{t('legal.privacyLink')}</Link>
      </li>
      <li>
        <Link to={PATHS.terms}>{t('legal.termsLink')}</Link>
      </li>
    </ul>
  );
  // One "Legal" landmark per page (the footer's); the notices beside a sign-in or demo door are
  // plain links, so the page never has two landmarks with the same name.
  return landmark ? <nav aria-label={t('legal.linksLabel')}>{list}</nav> : list;
}

/** "By signing in or trying the demo, you agree…" followed by both links. */
export function LegalNotice() {
  const t = useT();
  return (
    <div className="legal-notice">
      <p>{t('legal.agree')}</p>
      <LegalLinks landmark={false} />
    </div>
  );
}
