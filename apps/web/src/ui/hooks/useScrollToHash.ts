import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Scrolls to the element named in the URL hash (e.g. /#faq) after each navigation. */
export function useScrollToHash() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    target?.scrollIntoView?.({ block: 'start' });
  }, [hash, key]);
}
