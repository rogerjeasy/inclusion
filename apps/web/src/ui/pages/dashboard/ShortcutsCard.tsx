import { Link } from 'react-router-dom';
import { usePreferences, type MessageKey } from '../../../application';
import { Icon, type IconName } from '../../components';
import { PATHS } from '../../routing/paths';

const LINKS: readonly { to: string; icon: IconName; label: MessageKey }[] = [
  { to: PATHS.browse, icon: 'search', label: 'dash.quickBrowse' },
  { to: PATHS.doorCheck, icon: 'door', label: 'dash.quickDoor' },
  { to: PATHS.glossary, icon: 'book', label: 'dash.quickGlossary' },
  { to: PATHS.profiles, icon: 'people', label: 'dash.quickPeople' },
];

export function ShortcutsCard() {
  const { t } = usePreferences();
  return (
    <section className="card widget" aria-labelledby="shortcuts-title">
      <header className="widget__head">
        <h2 id="shortcuts-title" className="widget__title">
          {t('dash.quickTitle')}
        </h2>
      </header>
      <ul className="shortcuts">
        {LINKS.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="shortcut">
              <span className="icon-tile">
                <Icon name={l.icon} />
              </span>
              <span className="shortcut__label">{t(l.label)}</span>
              <Icon name="chevron-right" className="shortcut__go" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
