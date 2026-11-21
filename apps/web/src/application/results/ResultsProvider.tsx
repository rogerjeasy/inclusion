// Results Before the Call: the inbox on this device. It reads and writes only the patient's own
// workspace (through usePatient), reads reports and photos ONLY_ON_DEVICE, and asks the public test
// explainer (PREFER_IN_CLOUD) only with prompts built from the public test table. The UI reads it
// through useResults() and never touches models, the portal or storage.
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { FhirResource } from 'fhir/r4';
import { publicTestPrompt, type ExplainerLanguage } from '../../domain';
import { engineFacts as engineFactsOf } from '../../records/facts';
import { parseFhirText } from '../../records/fhir';
import {
  demoFeed,
  narrativePhotoPrompt,
  narrativePhotoSchema,
  narrativePrompt,
  narrativeSchema,
  validatePhoto,
} from '../../records/results';
import { useFeature } from '../config';
import { usePreferences } from '../preferences';
import { localIsoDate, MAX_PHOTO_BYTES, usePatient } from '../patient/PatientProvider';
import type {
  DeviceModelPort,
  InferenceSource,
  NotifierPort,
  TextLocatorPort,
} from '../patient/ports';
import type { SourceKind } from '../patient/state';
import { doorsFor, factsWith, ingest, seedResults, type IngestOutcome } from './inbox';
import type { ResultsPortalPort, TestExplainerPort } from './ports';
import {
  markSeen,
  parseResults,
  release,
  reminderDue,
  setCalm,
  snooze,
  unread,
  type CalmMode,
  type Delivery,
  type DeliverySource,
  type ResultsVault,
} from './state';

export interface ResultsServices {
  readonly portal: ResultsPortalPort;
  readonly explainer: TestExplainerPort;
}

/** No portal and no explainer model: the demo feed, files and the built-in glossary still work. */
export const NO_RESULTS_SERVICES: ResultsServices = {
  portal: {
    connect: async () => undefined,
    isReturning: () => false,
    complete: async () => Promise.reject(new Error('no-portal')),
    pull: async () => 'RECONNECT',
  },
  explainer: { explain: async () => null },
};

/** What the patient-side services lend the inbox (the same instances the rest of the app uses). */
export interface ResultsDeviceServices {
  readonly device: DeviceModelPort;
  readonly textLocator: TextLocatorPort;
  readonly notifier: NotifierPort;
  now(): Date;
}

export type CheckOutcome =
  | { readonly kind: 'NEW'; readonly id: string }
  | { readonly kind: 'NOTHING_NEW'; readonly backfill: number }
  | {
      readonly kind:
        | 'NO_SOURCE'
        | 'RECONNECT'
        | 'NOT_FHIR'
        | 'DEMO_ONLY'
        | 'DISABLED'
        | 'NOT_AN_IMAGE'
        | 'TOO_LARGE'
        | 'MODEL_UNAVAILABLE'
        | 'UNREADABLE'
        | 'FAILED';
    };

export type ExplainOutcome =
  | { readonly kind: 'MODEL'; readonly source: InferenceSource; readonly text: string }
  /** No model answered: the precompiled glossary entry (resultsTests.<id>.body) is shown. */
  | { readonly kind: 'GLOSSARY' };

export interface ResultsContextValue {
  readonly ready: boolean;
  readonly results: ResultsVault;
  readonly unread: number;
  readonly held: number;
  readonly reminderDue: boolean;
  /** Whether a portal is connected for re-pulls. */
  readonly portalConnected: boolean;
  readonly actions: {
    check(): Promise<CheckOutcome>;
    connectPortal(returnPath: string): Promise<void>;
    portalReturning(): boolean;
    completePortal(): Promise<CheckOutcome>;
    importFile(text: string, name: string): Promise<CheckOutcome>;
    /** Imports resources another device adapter read (HealthKit, Health Connect). */
    importResources(
      resources: readonly FhirResource[],
      label: string,
      source: DeliverySource,
    ): Promise<CheckOutcome>;
    snapPhoto(image: Blob, name: string): Promise<CheckOutcome>;
    /** The patient adds a delivery's values to their facts; returns the door changes. */
    addToFacts(id: string): Delivery | null;
    markSeen(id: string): void;
    setCalm(mode: CalmMode): void;
    teamCalled(): void;
    remindLater(): void;
    explain(testId: string): Promise<ExplainOutcome>;
  };
}

const ResultsContext = createContext<ResultsContextValue | null>(null);

const SOURCE_KIND: Readonly<Record<DeliverySource, SourceKind>> = {
  PORTAL: 'PORTAL',
  DEMO: 'SAMPLE',
  FILE: 'FILE',
  PHOTO: 'PHOTO',
  HEALTH: 'PORTAL',
};

const randomId = () => `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function ResultsProvider({
  services,
  device,
  children,
}: {
  services: ResultsServices;
  device: ResultsDeviceServices;
  children: ReactNode;
}) {
  const patient = usePatient();
  const { t, language } = usePreferences();
  const snapEnabled = useFeature('report_snap');
  const { state, ready, isDemo, actions: p, programs, now } = patient;
  const stored = useMemo(() => parseResults(state.results), [state.results]);
  const results = useMemo(
    () => stored ?? seedResults(state.facts, state.sampleId),
    // The seed is taken once from the facts as they are when the inbox first opens.
    [stored, state.sampleId],
  );
  const ref = useRef({ results, state });
  ref.current = { results, state };

  const screenInput = () => {
    const s = ref.current.state;
    return {
      trials: programs,
      profile: s.travel
        ? { lat: s.travel.lat, lon: s.travel.lon, radiusKm: s.travel.radiusKm }
        : null,
      verdicts: s.verdicts,
      now,
    };
  };

  const apply = (outcome: IngestOutcome): CheckOutcome => {
    p.updateResults((r) => {
      const base = parseResults(r) ?? ref.current.results;
      // Keep anything that changed while the delivery was read (calm mode, the portal session).
      return {
        results: {
          ...outcome.results,
          ...(base.calm !== undefined && { calm: base.calm }),
          ...(base.portal !== undefined &&
            outcome.results.portal === undefined && { portal: base.portal }),
        },
      };
    });
    return outcome.kind === 'NEW'
      ? { kind: 'NEW', id: outcome.delivery.id }
      : { kind: 'NOTHING_NEW', backfill: outcome.backfill };
  };

  const readWithModel = async (text: string): Promise<string | null> => {
    if ((await device.device.availability()) !== 'available') return null;
    // ONLY_ON_DEVICE: a report's text never leaves this device.
    return device.device.readText(narrativePrompt(text), narrativeSchema());
  };

  const run = async (
    resources: readonly FhirResource[],
    source: DeliverySource,
    label: string,
    extra: Partial<{ portal: unknown; dropped: number }> = {},
  ): Promise<CheckOutcome> => {
    const { results: r, state: s } = ref.current;
    const at = device.now();
    const outcome = await ingest(
      extra.portal !== undefined ? { ...r, portal: extra.portal } : r,
      s.facts,
      r.calm,
      {
        resources,
        source,
        label,
        id: randomId(),
        nowIso: at.toISOString(),
        today: localIsoDate(at),
        readWithModel,
        ...(extra.dropped !== undefined && { dropped: extra.dropped }),
      },
    );
    return apply(outcome);
  };

  const parse = (text: string): FhirResource[] | null => {
    try {
      return parseFhirText(text);
    } catch {
      return null;
    }
  };

  const checkDemo = async (): Promise<CheckOutcome> => {
    const feed = demoFeed(ref.current.state.sampleId ?? '');
    const cursor = ref.current.results.demoCursor ?? 0;
    const next = feed[cursor];
    if (!next) return { kind: 'NOTHING_NEW', backfill: 0 };
    const resources = (next.bundle.entry ?? []).flatMap((e) =>
      e.resource ? [e.resource as FhirResource] : [],
    );
    const out = await run(resources, 'DEMO', next.label);
    p.updateResults((r) => ({
      results: { ...(parseResults(r) ?? ref.current.results), demoCursor: cursor + 1 },
    }));
    return out;
  };

  const actions: ResultsContextValue['actions'] = {
    async check() {
      if (isDemo) return checkDemo();
      const session = ref.current.results.portal;
      if (session === undefined) return { kind: 'NO_SOURCE' };
      try {
        const pulled = await services.portal.pull(session);
        if (pulled === 'RECONNECT') return { kind: 'RECONNECT' };
        const resources = parse(pulled.resources);
        if (!resources) return { kind: 'NOTHING_NEW', backfill: 0 };
        return await run(resources, 'PORTAL', t('inbox.portalLabel'), { portal: pulled.session });
      } catch {
        return { kind: 'FAILED' };
      }
    },
    connectPortal: (returnPath) => services.portal.connect(returnPath),
    portalReturning: () => services.portal.isReturning(),
    async completePortal() {
      try {
        const pulled = await services.portal.complete();
        const resources = parse(pulled.resources);
        if (!resources) {
          p.updateResults((r) => ({
            results: { ...(parseResults(r) ?? ref.current.results), portal: pulled.session },
          }));
          return { kind: 'NOTHING_NEW', backfill: 0 };
        }
        return await run(resources, 'PORTAL', t('inbox.portalLabel'), { portal: pulled.session });
      } catch {
        return { kind: 'FAILED' };
      }
    },
    async importFile(text, name) {
      if (isDemo) return { kind: 'DEMO_ONLY' };
      const resources = parse(text);
      if (!resources) return { kind: 'NOT_FHIR' };
      return run(resources, 'FILE', name);
    },
    async importResources(resources, label, source) {
      if (isDemo) return { kind: 'DEMO_ONLY' };
      return run(resources, source, label);
    },
    async snapPhoto(image, name) {
      if (isDemo) return { kind: 'DEMO_ONLY' };
      if (!snapEnabled) return { kind: 'DISABLED' };
      if (!/^image\/(?:jpeg|png)$/.test(image.type)) return { kind: 'NOT_AN_IMAGE' };
      if (image.size > MAX_PHOTO_BYTES) return { kind: 'TOO_LARGE' };
      if ((await device.device.availability()) !== 'available')
        return { kind: 'MODEL_UNAVAILABLE' };
      let reply: string;
      try {
        // ONLY_ON_DEVICE: a document photo never goes to the cloud.
        reply = await device.device.readImage(
          narrativePhotoPrompt(),
          image,
          narrativePhotoSchema(),
        );
      } catch {
        return { kind: 'UNREADABLE' };
      }
      const words = await device.textLocator.read(image).catch(() => null);
      const text = words ? words.words.map((w) => w.text).join(' ') : null;
      const at = device.now();
      const photo = validatePhoto(reply, text, localIsoDate(at), randomId());
      if (photo.resources.length === 0) return { kind: 'UNREADABLE' };
      return run(photo.resources, 'PHOTO', name, { dropped: photo.dropped });
    },
    addToFacts(id) {
      const { results: r, state: s } = ref.current;
      const d = r.deliveries.find((x) => x.id === id);
      if (!d || d.status === 'ADDED') return null;
      const at = device.now().toISOString();
      const input = { ...screenInput(), facts: engineFactsOf(s.facts) };
      const doors = doorsFor(input, s.facts, d.candidates, at);
      const added: Delivery = { ...d, status: 'ADDED', addedAt: at, ...(doors && { doors }) };
      p.updateResults((raw, facts) => {
        const base = parseResults(raw) ?? r;
        return {
          results: { ...base, deliveries: base.deliveries.map((x) => (x.id === id ? added : x)) },
          ...(d.candidates.length > 0 && {
            facts: factsWith(facts, d.candidates, at),
            source: {
              kind: SOURCE_KIND[d.source],
              label: d.label,
              at,
              facts: new Set(d.candidates.map((c) => c.id)).size,
            },
          }),
        };
      });
      return added;
    },
    markSeen: (id) =>
      p.updateResults((r) => ({ results: markSeen(parseResults(r) ?? ref.current.results, id) })),
    setCalm: (mode) =>
      p.updateResults((r) => ({ results: setCalm(parseResults(r) ?? ref.current.results, mode) })),
    teamCalled: () =>
      p.updateResults((r) => ({ results: release(parseResults(r) ?? ref.current.results) })),
    remindLater: () =>
      p.updateResults((r) => ({
        results: snooze(parseResults(r) ?? ref.current.results, device.now()),
      })),
    async explain(testId) {
      const prompt = publicTestPrompt(testId, language as ExplainerLanguage);
      if (!prompt) return { kind: 'GLOSSARY' };
      const r = await services.explainer.explain(prompt).catch(() => null);
      return r ? { kind: 'MODEL', source: r.source, text: r.text } : { kind: 'GLOSSARY' };
    },
  };

  // Calm mode's reminder: one quiet notification (no health information on the lock screen).
  const due = ready && reminderDue(results, device.now());
  const notified = useRef(false);
  useEffect(() => {
    if (!due || notified.current) return;
    notified.current = true;
    device.notifier.show(t('inbox.notify.title'), t('inbox.notify.body'));
    p.updateResults((r) => ({
      results: {
        ...(parseResults(r) ?? ref.current.results),
        remindedAt: device.now().toISOString(),
      },
    }));
  }, [due]);

  const waiting = unread(results);
  const value: ResultsContextValue = {
    ready,
    results,
    unread: waiting.filter((d) => d.status === 'NEW').length,
    held: waiting.filter((d) => d.status === 'HELD').length,
    reminderDue:
      due || (results.remindedAt !== undefined && waiting.some((d) => d.status === 'HELD')),
    portalConnected: results.portal !== undefined,
    actions,
  };
  return <ResultsContext.Provider value={value}>{children}</ResultsContext.Provider>;
}

export function useResults(): ResultsContextValue {
  const v = useContext(ResultsContext);
  if (!v) throw new Error('useResults must be used inside <ResultsProvider>.');
  return v;
}

/** Whether a results inbox is mounted (other screens may show a badge only when it is). */
export const useResultsOptional = (): ResultsContextValue | null => useContext(ResultsContext);
