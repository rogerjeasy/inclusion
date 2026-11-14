// English: the source catalog. Every user-facing string in the web app lives here (AGENTS.md §5).
// Other languages translate these keys; any key they leave out falls back to this text.
// Placeholders in {braces} are filled in at runtime and must be kept in every translation.

export const en = {
  app: {
    name: 'Inclusion',
    loading: 'Loading…',
  },
  preferences: {
    label: 'Preferences',
    language: 'Language',
    deviceLanguage: 'Device language ({language})',
    appearance: 'Appearance',
    themeSystem: 'Match device',
    themeLight: 'Light',
    themeDark: 'Dark',
  },
  update: {
    ready: 'A new version of Inclusion is ready.',
    now: 'Update now',
    later: 'Later',
    failed: 'The update didn’t install. Reload the page.',
  },
  landing: {
    eyebrow: 'Clinical-trial matching',
    title: 'The cloud reads the trials. Your phone reads you.',
    lede: 'Find recruiting cancer trials that may fit you, without handing your medical records to anyone.',
    pointsLabel: 'Why Inclusion',
    deviceTitle: 'Your records stay on this device',
    deviceBody:
      'Inclusion checks your records against recruiting trials on your phone or computer. Nothing is uploaded.',
    noAccountTitle: 'No account needed',
    noAccountBody: 'Try it right away. Create an account only if you want one.',
    demoTitle: 'A safe demo',
    demoBody: 'The demo uses a synthetic patient. Each demo is private to you and starts fresh.',
  },
  demo: {
    start: 'Try the demo',
    starting: 'Starting the demo…',
    restart: 'Restart demo',
    end: 'End demo',
    badge: 'Demo',
    banner:
      'You’re seeing a synthetic patient. This demo is private to you and isn’t saved to an account.',
  },
  auth: {
    signInTitle: 'Sign in',
    createTitle: 'Create an account',
    signInSubmit: 'Sign in',
    createSubmit: 'Create account',
    newHere: 'New to Inclusion?',
    createLink: 'Create an account',
    haveAccount: 'Already have an account?',
    signInLink: 'Sign in',
    signOut: 'Sign out',
    google: 'Continue with Google',
    apple: 'Continue with Apple',
    phone: 'Continue with phone number',
    orEmail: 'or with email',
    email: 'Email',
    password: 'Password',
    emailLink: 'Email me a sign-in link',
    forgotPassword: 'Forgot your password?',
    resetSent: 'If an account exists for this email, we sent a link to reset the password.',
    linkSent: 'We sent a sign-in link to {email}. Open it on this device to finish.',
  },
  phone: {
    title: 'Sign in with your phone',
    number: 'Phone number',
    placeholder: '+1 555 123 4567',
    hint: 'We’ll text you a code. Standard message rates may apply. We use your number only to sign you in.',
    send: 'Send code',
    codeSent: 'We sent a 6-digit code to {phone}.',
    code: 'Code',
    confirm: 'Sign in',
    changeNumber: 'Use a different number',
    otherMethods: 'Other ways to sign in',
  },
  emailLink: {
    title: 'Finish signing in',
    invalid: 'This isn’t a valid sign-in link. Ask for a new one.',
    signingIn: 'Signing you in…',
    otherDevice:
      'You opened the link on a different device. Enter the email address this link was sent to. Only continue if you asked for this link yourself.',
    activeAccount:
      'You’re already signed in. Continuing signs you out and signs you in with this link instead.',
    activeDemo: 'You’re in a demo. Continuing ends the demo and signs you in with this link.',
    continue: 'Continue',
    stay: 'Stay signed in',
    submit: 'Sign in',
    back: 'Back to sign in',
  },
  dashboard: {
    eyebrow: 'Dashboard',
    welcome: 'Welcome',
    welcomeName: 'Welcome, {name}',
    lede: 'Your possible trial matches will appear here.',
  },
  validation: {
    email: 'Enter a valid email address, like name@example.com.',
    passwordRequired: 'Enter your password.',
    passwordLength: 'Use a password with at least {min} characters.',
    phone: 'Enter your number with the country code, like +1 555 123 4567.',
    code: 'Enter the 6-digit code from the text message.',
  },
  errors: {
    'invalid-credentials': 'That email and password don’t match. Check them and try again.',
    'invalid-email': 'Enter a valid email address, like name@example.com.',
    'weak-password': 'Use a password with at least 8 characters.',
    'email-in-use': 'An account with this email already exists. Sign in instead.',
    'account-exists-with-other-provider':
      'This email is already linked to another sign-in method. Use that method to sign in.',
    'popup-closed': 'The sign-in window was closed before you finished. Try again.',
    'provider-unavailable': 'This sign-in method isn’t available yet. Use another one.',
    'invalid-phone':
      'We can’t send a code to this number. Check it, including the country code, or use another sign-in method.',
    'invalid-code': 'That code isn’t right. Check the text message and try again.',
    'code-expired': 'That code has expired. Ask for a new one.',
    'invalid-link': 'This sign-in link has expired or was already used. Ask for a new one.',
    'captcha-failed': 'We couldn’t confirm you’re not a robot. Reload the page and try again.',
    'too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
    network: 'You seem to be offline. Check your connection and try again.',
    unknown: 'Something went wrong while signing in. Try again.',
  },
};

export type Catalog = typeof en;
