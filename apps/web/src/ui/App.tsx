import { lazy, Suspense, useCallback, useMemo } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import {
  AppUpdateProvider,
  ConfigProvider,
  NO_RESULTS_SERVICES,
  PulseAlertBridge,
  PulseShareBridge,
  PatientProvider,
  PreferencesProvider,
  PulseProvider,
  RelayProvider,
  ResultsProvider,
  SessionProvider,
  ShowcaseProvider,
  TrialsProvider,
  VisitLoopProvider,
  type AppUpdatePort,
  type ConfigPort,
  type HearthServices,
  type PatientServices,
  type ResultsServices,
  type PulseServices,
  type AuthPort,
  type Language,
  type PreferencesPort,
  type ShowcasePort,
  type TrialsPort,
} from '../application';
import { PageStatus, UpdateBanner } from './components';
import { UpdateGate } from './components/UpdateGate';
import { WorkspaceLayout } from './components/workspace/WorkspaceLayout';
import { HearthRoot } from './components/hearth/HearthRoot';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { FinishEmailLinkPage } from './pages/FinishEmailLinkPage';
import { LandingPage } from './pages/LandingPage';
import { PhoneSignInPage } from './pages/PhoneSignInPage';
import { BriefPage } from './pages/BriefPage';
import { ComparePage } from './pages/ComparePage';
import { GlossaryPage } from './pages/GlossaryPage';
import { BrowsePage, PublicBrowsePage } from './pages/BrowsePage';
import { PublicTrialPage } from './pages/PublicTrialPage';
import { InterviewPage } from './pages/InterviewPage';
import { PressurePage } from './pages/PressurePage';
import { ProfilesPage } from './pages/ProfilesPage';
import { HearthPage } from './pages/HearthPage';
import { DoorCheckPage } from './pages/DoorCheckPage';
import { CrossroadsPage } from './pages/CrossroadsPage';
import { VisitsPage } from './pages/VisitsPage';
import { FactsPage } from './pages/FactsPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { PulsePage } from './pages/PulsePage';
import { SymptomStoryPage } from './pages/SymptomStoryPage';
import { RecordsPage } from './pages/RecordsPage';
import { ResultsPage } from './pages/ResultsPage';
import { InboxPage } from './pages/InboxPage';
import { TimelinePage } from './pages/TimelinePage';
import { TrialPage } from './pages/TrialPage';
import { AudiencePage } from './pages/site/AudiencePage';
import { ExplorePage } from './pages/site/ExplorePage';
import { FaqPage } from './pages/site/FaqPage';
import { FeaturesPage } from './pages/site/FeaturesPage';
import { HowItWorksPage } from './pages/site/HowItWorksPage';
import { PrivacyPolicyPage, TermsPage } from './pages/site/LegalPages';
import { SecurityPage } from './pages/site/SecurityPage';
import { GuestOnly, RequireSession } from './routing/guards';
import { PATHS } from './routing/paths';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './styles/index.css';

// The clinician viewer is lazy-loaded, contains no AI code and needs no session.
const BriefViewer = lazy(() => import('../viewer/BriefViewer'));

/** Everything the UI needs from outside, wired in main.tsx (and faked in tests). */
export interface AppServices {
  auth: AuthPort;
  updates: AppUpdatePort;
  /** Remote Config (OPS-05): kill switches, sizes, minimum app version. */
  config: ConfigPort;
  preferences: PreferencesPort;
  showcase: ShowcasePort;
  trials: TrialsPort;
  patient: PatientServices;
  /** Results Before the Call: portal re-pull and the public test explainer (optional in tests). */
  results?: ResultsServices;
  /** Hearth, the family circle (PRV-14). Without it, the workspace has no circle. */
  hearth?: HearthServices;
}

/** Routes without the router, so tests can mount them in a MemoryRouter. */
export function AppRoutes({
  services: { auth, updates, config, preferences, showcase, trials, patient, results, hearth },
}: {
  services: AppServices;
}) {
  // Firebase's emails and SMS (verification, reset, sign-in links, codes) follow the app language.
  const syncAuthLanguage = useCallback((language: Language) => auth.setLanguage(language), [auth]);
  // Daily Pulse: the on-device model, local notifications and the bundle's triage program.
  const pulse: PulseServices = useMemo(
    () => ({
      device: patient.device,
      notifier: patient.notifier,
      now: patient.now,
      ...(trials.triageProgram && {
        triageProgram: () => trials.triageProgram?.() ?? Promise.resolve(null),
      }),
    }),
    [patient, trials],
  );
  return (
    <PreferencesProvider preferences={preferences} onLanguageChange={syncAuthLanguage}>
      <ConfigProvider config={config}>
        <AppUpdateProvider updates={updates}>
          <UpdateGate>
            <ShowcaseProvider showcase={showcase}>
              <RelayProvider relay={patient.relay}>
                <UpdateBanner />
                <Suspense fallback={<PageStatus />}>
                  <Routes>
                    <Route path={PATHS.brief} element={<BriefViewer />} />
                    <Route
                      element={
                        <SessionProvider auth={auth}>
                          <Outlet />
                        </SessionProvider>
                      }
                    >
                      <Route element={<GuestOnly />}>
                        <Route path={PATHS.home} element={<LandingPage />} />
                        <Route path={PATHS.signIn} element={<AuthPage mode="sign-in" />} />
                        <Route path={PATHS.phoneSignIn} element={<PhoneSignInPage />} />
                        <Route path={PATHS.createAccount} element={<AuthPage mode="create" />} />
                      </Route>
                      {/* Outside GuestOnly: opening a sign-in link replaces whatever session is open. */}
                      <Route path={PATHS.finishEmailLink} element={<FinishEmailLinkPage />} />
                      {/* The public site's pages: open to everyone, signed in or not. */}
                      <Route path={PATHS.howItWorks} element={<HowItWorksPage />} />
                      <Route path={PATHS.features} element={<FeaturesPage />} />
                      <Route path={PATHS.explore} element={<ExplorePage />} />
                      <Route path={PATHS.security} element={<SecurityPage />} />
                      <Route path={PATHS.faq} element={<FaqPage />} />
                      <Route path={PATHS.audience} element={<AudiencePage />} />
                      <Route path={PATHS.privacyPolicy} element={<PrivacyPolicyPage />} />
                      <Route path={PATHS.terms} element={<TermsPage />} />
                      {/* Public, no account needed: the open Criteria Pressure Map (ECO-02). */}
                      <Route
                        path={PATHS.pressure}
                        element={<PressurePage pressure={patient.pressure} />}
                      />
                      {/* Public, no account needed: every compiled trial, browsed on the device (TRI-09). */}
                      <Route
                        element={
                          <TrialsProvider trials={trials}>
                            <Outlet />
                          </TrialsProvider>
                        }
                      >
                        <Route path={PATHS.exploreTrials} element={<PublicBrowsePage />} />
                        <Route path={PATHS.exploreTrial} element={<PublicTrialPage />} />
                      </Route>
                      <Route element={<RequireSession />}>
                        <Route
                          element={
                            <TrialsProvider trials={trials}>
                              <PatientProvider services={patient}>
                                <ResultsProvider
                                  services={results ?? NO_RESULTS_SERVICES}
                                  device={patient}
                                >
                                  <VisitLoopProvider
                                    services={patient}
                                    explainer={(results ?? NO_RESULTS_SERVICES).explainer}
                                  >
                                    <PulseProvider services={pulse}>
                                      {hearth ? (
                                        <HearthRoot services={hearth}>
                                          <PulseAlertBridge />
                                          <PulseShareBridge />
                                          <WorkspaceLayout />
                                        </HearthRoot>
                                      ) : (
                                        <WorkspaceLayout />
                                      )}
                                    </PulseProvider>
                                  </VisitLoopProvider>
                                </ResultsProvider>
                              </PatientProvider>
                            </TrialsProvider>
                          }
                        >
                          <Route path={PATHS.dashboard} element={<DashboardPage />} />
                          <Route path={PATHS.pulse} element={<PulsePage />} />
                          <Route path={PATHS.pulseStory} element={<SymptomStoryPage />} />
                          <Route path={PATHS.records} element={<RecordsPage />} />
                          <Route path={PATHS.facts} element={<FactsPage />} />
                          <Route path={PATHS.timeline} element={<TimelinePage />} />
                          <Route path={PATHS.results} element={<ResultsPage />} />
                          <Route path={PATHS.inbox} element={<InboxPage />} />
                          <Route path={PATHS.trial} element={<TrialPage />} />
                          <Route path={PATHS.doorCheck} element={<DoorCheckPage />} />
                          <Route path={PATHS.crossroads} element={<CrossroadsPage />} />
                          <Route path={PATHS.compare} element={<ComparePage />} />
                          <Route path={PATHS.glossary} element={<GlossaryPage />} />
                          <Route path={PATHS.browse} element={<BrowsePage />} />
                          <Route path={PATHS.interview} element={<InterviewPage />} />
                          <Route path={PATHS.profiles} element={<ProfilesPage />} />
                          <Route path={PATHS.careBrief} element={<BriefPage />} />
                          <Route path={PATHS.visits} element={<VisitsPage />} />
                          <Route path={PATHS.privacy} element={<PrivacyPage />} />
                          {hearth && <Route path={PATHS.circle} element={<HearthPage />} />}
                          {hearth && <Route path={PATHS.circleJoin} element={<HearthPage />} />}
                        </Route>
                      </Route>
                      <Route path="*" element={<Navigate to={PATHS.home} replace />} />
                    </Route>
                  </Routes>
                </Suspense>
              </RelayProvider>
            </ShowcaseProvider>
          </UpdateGate>
        </AppUpdateProvider>
      </ConfigProvider>
    </PreferencesProvider>
  );
}

export function App({ services }: { services: AppServices }) {
  return (
    <BrowserRouter>
      <AppRoutes services={services} />
    </BrowserRouter>
  );
}
