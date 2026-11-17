import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useT } from '../../../application';
import { PATHS } from '../../routing/paths';
import { Icon } from '../Icon';

/** Search every trial from anywhere in the workspace; opens All trials with the words filled in. */
export function TopbarSearch() {
  const t = useT();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const words = q.trim().slice(0, 100);
    navigate(words ? `${PATHS.browse}?q=${encodeURIComponent(words)}` : PATHS.browse);
  };
  return (
    <>
      <form role="search" className="topbar-search" onSubmit={submit}>
        <label className="topbar-search__field">
          <Icon name="search" />
          <span className="visually-hidden">{t('shell.search')}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('shell.searchPlaceholder')}
            enterKeyHint="search"
          />
        </label>
        <button type="submit" className="visually-hidden">
          {t('shell.searchSubmit')}
        </button>
      </form>
      <Link
        to={PATHS.browse}
        className="topbar-icon topbar-search__icon"
        aria-label={t('shell.search')}
      >
        <Icon name="search" />
      </Link>
    </>
  );
}
