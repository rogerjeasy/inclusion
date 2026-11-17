import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** A new page starts at the top, unless the URL names a place on it (#hash). */
export function useScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) return;
    window.scrollTo?.({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, hash]);
}
