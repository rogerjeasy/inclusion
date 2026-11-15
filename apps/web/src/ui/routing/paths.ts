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

/** The trial detail route for one NCT ID. */
export const trialPath = (nctId: string): string => `/trials/${encodeURIComponent(nctId)}`;
