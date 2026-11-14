import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Showcase, ShowcasePort } from './types';

export type ShowcaseState =
  { status: 'loading' } | { status: 'ready'; data: Showcase } | { status: 'error' };

const ShowcaseContext = createContext<ShowcaseState | null>(null);

/** Loads home-page content once and shares it with every section. */
export function ShowcaseProvider({
  showcase,
  children,
}: {
  showcase: ShowcasePort;
  children: ReactNode;
}) {
  const [state, setState] = useState<ShowcaseState>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    showcase.load().then(
      (data) => live && setState({ status: 'ready', data }),
      () => live && setState({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [showcase]);

  return <ShowcaseContext.Provider value={state}>{children}</ShowcaseContext.Provider>;
}

export function useShowcase(): ShowcaseState {
  const value = useContext(ShowcaseContext);
  if (!value) throw new Error('useShowcase must be used inside <ShowcaseProvider>.');
  return value;
}
