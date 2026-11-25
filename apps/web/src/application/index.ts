// Application layer: onboarding, screening orchestrator, brief builder, bundle watcher.
export * from './session';
export * from './appUpdate';
export * from './i18n';
export * from './preferences';
export * from './showcase';
export * from './trials';
export * from './patient';
export * from './hearth';
export * from './glossary';
export * from './config';
export * from './reportCard';
export * from './crossroads';
export * from './pulse';
export * from './legal';
// The UI reads domain types and the fact catalog through the application layer (AGENTS.md §4.1).
export * from '../domain';
export type {
  Candidate,
  FactStore,
  ForgedFact,
  FactSource,
  DocumentKind,
  FactMethod,
} from '../records/facts';
export { suggestedValue, dateOf } from '../records/facts';
export type { Box, OcrWord } from '../records/notes/locate';
export type { Timeline, Regimen, Setting } from '../records/lines';
export { mergeWithNext, splitCourse, setSetting, countLines } from '../records/lines';
export { searchDrugs, findDrug, type DrugEntry } from '../records/drugs';
export {
  publicDrug,
  publicDrugPrompt,
  isDrugPrompt,
  type PublicDrugPrompt,
  type PublicPrompt,
} from '../records/drugExplainer';
export { SAMPLE_PATIENTS, type SampleId } from '../records/samples';
export {
  acceptsFreeText,
  interviewPlan,
  type InterviewReading,
  type PlannedStep,
} from '../records/interview';
export type {
  AvsReading,
  AvsAnswer,
  AvsMedication,
  AvsProcedure,
  AvsNextVisit,
} from '../records/afterVisit';
export * from './results';
