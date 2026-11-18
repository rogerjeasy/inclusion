import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** Frames to wait for a target that renders after the page (the workspace loads first). */
const MAX_FRAMES = 60;

/** Scrolls to the element named in the URL hash (e.g. /#faq) after each navigation. */
export function useScrollToHash() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = decodeURIComponent(hash.slice(1));
    let frame = 0;
    let handle = 0;
    const tryScroll = () => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView?.({ block: 'start' });
        return;
      }
      if (++frame < MAX_FRAMES && typeof requestAnimationFrame === 'function')
        handle = requestAnimationFrame(tryScroll);
    };
    tryScroll();
    return () => {
      if (handle && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
    };
  }, [hash, key]);
}
