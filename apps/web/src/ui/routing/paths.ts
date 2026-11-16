/** Every app route, defined once. */
export const PATHS = {
  home: '/',
  signIn: '/sign-in',
  phoneSignIn: '/sign-in/phone',
  finishEmailLink: '/finish-sign-in',
  createAccount: '/create-account',
  dashboard: '/dashboard',
  records: '/records',
  facts: '/facts',
  timeline: '/timeline',
  results: '/results',
  trial: '/trials/:nctId',
  doorCheck: '/door-check',
  compare: '/saved',
  glossary: '/glossary',
  browse: '/browse',
  interview: '/interview',
  pressure: '/pressure',
  profiles: '/people',
  careBrief: '/brief',
  privacy: '/privacy',
  brief: '/b/:id',
} as const;

/** Home-page sections, linked from the header and footer (e.g. /#how-it-works). */
export const SECTIONS = {
  howItWorks: 'how-it-works',
  trials: 'trials',
  features: 'features',
  privacy: 'privacy',
  faq: 'faq',
} as const;
export type SectionId = (typeof SECTIONS)[keyof typeof SECTIONS];

/** The glossary, scrolled to one term. */
export const glossaryPath = (term: string): string => `/glossary#term-${term}`;

/** The compare screen with these trials picked. */
export const comparePath = (ids: readonly string[]): string =>
  ids.length > 0 ? `/saved?ids=${ids.map(encodeURIComponent).join(',')}` : '/saved';

/** The trial detail route for one NCT ID. */
export const trialPath = (nctId: string): string => `/trials/${encodeURIComponent(nctId)}`;
