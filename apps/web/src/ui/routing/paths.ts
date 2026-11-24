/** Every app route, defined once. */
export const PATHS = {
  home: '/',
  // Public pages, open to everyone (signed in or not).
  howItWorks: '/how-it-works',
  explore: '/explore',
  features: '/features',
  security: '/security',
  faq: '/faq',
  audience: '/who-its-for',
  // Public legal pages: readable before signing in or starting the demo.
  privacyPolicy: '/privacy-policy',
  terms: '/terms',
  signIn: '/sign-in',
  phoneSignIn: '/sign-in/phone',
  finishEmailLink: '/finish-sign-in',
  createAccount: '/create-account',
  dashboard: '/dashboard',
  pulse: '/pulse',
  pulseStory: '/pulse/story',
  records: '/records',
  facts: '/facts',
  timeline: '/timeline',
  results: '/results',
  /** Results Before the Call: new lab values and reports. */
  inbox: '/new-results',
  trial: '/trials/:nctId',
  doorCheck: '/door-check',
  crossroads: '/crossroads',
  compare: '/saved',
  glossary: '/glossary',
  browse: '/browse',
  interview: '/interview',
  pressure: '/pressure',
  profiles: '/people',
  careBrief: '/brief',
  visits: '/visits',
  privacy: '/privacy',
  // Hearth, the family circle (PRV-14); the join link carries the pairing code in its #fragment.
  circle: '/circle',
  circleJoin: '/circle/join',
  brief: '/b/:id',
  // Browse without records, no session needed (TRI-09).
  exploreTrials: '/explore/trials',
  exploreTrial: '/explore/trials/:nctId',
} as const;

/** The glossary, scrolled to one term. */
export const glossaryPath = (term: string): string => `/glossary#term-${term}`;

/** The compare screen with these trials picked. */
export const comparePath = (ids: readonly string[]): string =>
  ids.length > 0 ? `/saved?ids=${ids.map(encodeURIComponent).join(',')}` : '/saved';

/** The public (no session) page of one trial. */
export const publicTrialPath = (nctId: string): string =>
  `/explore/trials/${encodeURIComponent(nctId)}`;

/** The trial detail route for one NCT ID. */
export const trialPath = (nctId: string): string => `/trials/${encodeURIComponent(nctId)}`;
