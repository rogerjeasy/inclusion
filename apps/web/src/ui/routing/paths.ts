/** Every app route, defined once. */
export const PATHS = {
  home: '/',
  signIn: '/sign-in',
  phoneSignIn: '/sign-in/phone',
  finishEmailLink: '/finish-sign-in',
  createAccount: '/create-account',
  dashboard: '/dashboard',
  brief: '/b/:id',
} as const;
