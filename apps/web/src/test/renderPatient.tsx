// Renders a signed-in patient screen with fakes: a demo session, a ready bundle with the given
// trials, and a vault seeded with any patient state.
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  EMPTY_PATIENT,
  PATIENT_KEY,
  type CriteriaProgram,
  type PatientServices,
  type PatientState,
  type ResultsServices,
} from '../application';
import { AppRoutes } from '../ui/App';
import { fakeAuth } from './fakeAuth';
import { fakePatient } from './fakePatient';
import { fakePreferences } from './fakePreferences';
import { fakeShowcase } from './fakeShowcase';
import { fakeTrials } from './fakeTrials';
import { fakeUpdates } from './fakeUpdates';
import { fakeConfig, type FakeConfigOptions } from './fakeConfig';
import { FAKE_PROGRAMS } from './fakePrograms';
import { fakeDirectNetwork } from './fakeDirect';
import { fakeHearth } from './fakeHearth';

export interface RenderPatientOptions {
  readonly state?: Partial<PatientState>;
  readonly programs?: readonly CriteriaProgram[];
  readonly patient?: Partial<PatientServices>;
  readonly uid?: string;
  /** Hearth: give the circle a (fake) WebRTC network for the direct link. */
  readonly hearthDirect?: boolean;
  /** Sign in with an account instead of the demo. */
  readonly account?: boolean;
  /** No session at all (public pages). */
  readonly guest?: boolean;
  /** Other records already in the user's vault (e.g. the app lock). */
  readonly seed?: Readonly<Record<string, unknown>>;
  /** Remote Config overrides (kill switches, sizes, minimum version). */
  readonly config?: FakeConfigOptions;
  /** Results Before the Call: portal and explainer fakes. */
  readonly results?: ResultsServices;
}

export async function renderPatient(path: string, options: RenderPatientOptions = {}) {
  const uid = options.uid ?? 'demo-1';
  const patient = fakePatient(options.patient);
  await patient.port.openVault(uid).set(PATIENT_KEY, { ...EMPTY_PATIENT, ...options.state });
  for (const [k, v] of Object.entries(options.seed ?? {}))
    await patient.port.openVault(uid).set(k, v);
  const config = fakeConfig(options.config);
  const hearth = fakeHearth(
    patient.port,
    options.hearthDirect ? fakeDirectNetwork(patient.port.ledger).port : undefined,
  );
  const trials = fakeTrials(undefined, options.programs ?? FAKE_PROGRAMS);
  const auth = fakeAuth(
    options.guest
      ? { status: 'signed-out' }
      : options.account
        ? {
            status: 'account',
            uid,
            email: 'test@example.com',
            displayName: null,
            emailVerified: true,
            providers: ['password'],
          }
        : { status: 'demo', uid },
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes
        services={{
          auth: auth.port,
          updates: fakeUpdates().port,
          config: config.port,
          preferences: fakePreferences().port,
          showcase: fakeShowcase().port,
          trials: trials.port,
          patient: patient.port,
          ...(options.results && { results: options.results }),
          hearth: hearth.port,
        }}
      />
    </MemoryRouter>,
  );
  return { patient, auth, trials, config, hearth };
}
