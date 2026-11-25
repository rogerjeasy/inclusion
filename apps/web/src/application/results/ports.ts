// Ports Results Before the Call needs from infrastructure. The application decides; infra talks to
// the portal and the models, and records every request in the privacy ledger (egress module).
import type { PublicPrompt } from '../../records/drugExplainer';
import type { InferenceSource } from '../patient/ports';

/** A portal delivery: the resources as JSON text, and the token state to keep (sealed) for next time. */
export interface PortalPull {
  readonly resources: string;
  readonly session: unknown;
}

/** Re-pulling the patient portal (SMART on FHIR), with its refresh token when it gave one. */
export interface ResultsPortalPort {
  /**
   * Starts a sign-in at the portal (redirect); it returns to `returnPath`. `workspace` is the open
   * workspace's opaque tag: the sign-in may finish only in that workspace.
   */
  connect(returnPath: string, workspace: string): Promise<void>;
  /** The page was opened by the portal's redirect. */
  isReturning(): boolean;
  /** Finishes the sign-in and pulls the records; rejects when `workspace` didn't start it. */
  complete(workspace: string): Promise<PortalPull>;
  /** Pulls again with the kept token state (refreshing it if needed); RECONNECT when it can't. */
  pull(session: unknown): Promise<PortalPull | 'RECONNECT'>;
}

export interface Explanation {
  readonly text: string;
  /** Where the SDK says the model ran. */
  readonly source: InferenceSource;
}

/**
 * The public test explainer: a model instance of its own that PREFERS THE CLOUD (public text only),
 * falling back to the on-device model. Its only input type is a PublicPrompt (a PublicTestPrompt or a
 * PublicDrugPrompt), which can only be built from the public test table or the RxNorm table. Null when no model answered (the precompiled glossary entry is
 * shown instead). Every call is on the privacy ledger with the source the SDK reports.
 */
export interface ExplainOptions {
  /** False in a demo: a demo never spends on a cloud model (on-device, then the glossary). */
  readonly allowCloud?: boolean;
}

export interface TestExplainerPort {
  explain(prompt: PublicPrompt, options?: ExplainOptions): Promise<Explanation | null>;
}
