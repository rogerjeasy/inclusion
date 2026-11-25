// The matching engine (architecture §9): pure, deterministic, conformance-tested.
export * from './types';
export type { IsoDate, Window } from './dates';
export { FACTS, factDef, expandSet, type FactDef, type FactKind } from './catalog';
export { evaluate, factsOf, type Evaluation } from './predicates';
export { outcomeOf, evaluateTrial, type SoftOverride, type TrialEvaluation } from './classify';
export { haversineKm } from './geo';
export { phaseRank } from './rank';
export { screen, screenTrial, EngineInputError } from './screen';
export {
  changedFacts,
  dependencyIndex,
  screenIncremental,
  type IncrementalScreen,
  type ScreenCache,
} from './incremental';
export {
  summarize,
  estimateTokens,
  formatNumber,
  SUMMARY_TOKEN_BUDGET,
  SUMMARY_TOKEN_CEILING,
} from './summary';
export {
  planJudging,
  buildJudgePrompt,
  JUDGE_RESPONSE_SCHEMA,
  validateJudgeReply,
  mergeVerdicts,
  MAX_BATCH_SIZE,
  type JudgeBatch,
  type JudgeQuestion,
  type JudgeReply,
  type ValidatedVerdict,
  type ValidationReason,
} from './judge';
export {
  applyAudit,
  auditTargets,
  AUDIT_RESPONSE_SCHEMA,
  buildAuditPrompt,
  readAuditReply,
} from './audit';
export { settleSoftQuestion, settleQuestions, settleVerdicts, KPS_BANDS } from './settle';
export {
  doorCheck,
  applyPlan,
  eligibilityCalendar,
  oneFactAway,
  nearMisses,
  type TreatmentPlan,
  type DoorCheckResult,
  type DoorChange,
  type CalendarEntry,
  type FactImpact,
  type NearMiss,
} from './simulators';
export {
  crossroads,
  simulatePath,
  stopMonths,
  travelTo,
  visitRate,
  INVESTIGATIONAL_CLASS,
  MAX_STOP_MONTHS,
  MIN_STOP_MONTHS,
  TRAVEL_KMH,
  type CrossroadsDate,
  type CrossroadsDoor,
  type CrossroadsEvent,
  type CrossroadsEventKind,
  type CrossroadsOptions,
  type CrossroadsOutcome,
  type CrossroadsPath,
  type CrossroadsPathKind,
  type CrossroadsResult,
  type CrossroadsStatus,
  type CrossroadsTravel,
} from './crossroads';
