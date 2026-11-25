// Hearth (PRV-14) in the patient's workspace: the open profile's circle, its pairing flows, the
// encrypted sync of facts, results, screening summaries and alerts, the inference relay (as a
// requester and as a host) and the privacy-ladder router it gives PatientProvider. Each profile
// (REC-14) has its own circle, kept in that profile's own encrypted vault.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AUDIT_RESPONSE_SCHEMA,
  cleanName,
  JUDGE_RESPONSE_SCHEMA,
  lwwValues,
  parseAlert,
  screeningOf,
  type AlertKind,
  type AlertMessageKey,
  type CircleAlert,
  type CircleRole,
  type DirectStatus,
  type FactInput,
  type LadderChoice,
  type LwwMap,
  type MemberInfo,
  type PulseDay,
  type RelayRequest,
  type ScreeningInfo,
} from '../../domain';
import { engineFacts } from '../../records/facts';
import { useT } from '../preferences';
import { isActive, useSession } from '../session';
import { useTrials } from '../trials';
import { packVerdicts, parseDemoPack } from '../patient/demoPack';
import { localIsoDate, usePatient } from '../patient/PatientProvider';
import { profileOwner } from '../patient/profiles';
import type { DeviceModelPort, JudgeRouter, NotifierPort, VaultPort } from '../patient/ports';
import {
  admit,
  announce,
  answerInvite,
  cancelInvite,
  createCircle,
  EMPTY_VIEW,
  leave,
  readAnswer,
  readWelcome,
  startInvite,
  type CircleDeps,
  type CircleView,
  type Invite,
  type JoinError,
  type Joining,
  type PendingJoiner,
} from './circle';
import type { CircleMailboxPort, HearthCryptoPort, MailItem } from './ports';
import { ladderJudge, packReply, pickHost, type HostInfo } from './relay';
import { sharedPulseDays } from './pulseShare';
import { circleSharing, sharingWrites, type CircleSharing } from './sharing';
import { openCircleSession, type DirectLinkPort } from './direct';
import type { CircleSession } from './session';
import { HearthPushHost } from './HearthPush';
import { forgetPush, pingCircle, type HearthPushServices } from './push';
import {
  EMPTY_HEARTH,
  HEARTH_KEY,
  parseHearth,
  SEEN_ALERTS_MAX,
  type HearthMembership,
  type HearthSettings,
  type HearthState,
} from './state';

export interface HearthServices {
  readonly crypto: HearthCryptoPort;
  /** Firestore capability mailboxes. */
  readonly mailbox: CircleMailboxPort;
  /** A fresh in-memory mailbox: the demo's simulated family laptop, in this browser only. */
  readonly demoMailbox: () => CircleMailboxPort;
  readonly openVault: (owner: string) => VaultPort;
  readonly device: DeviceModelPort;
  readonly notifier: NotifierPort;
  readonly demoPack: (bundleVersion: number) => Promise<unknown>;
  readonly now: () => Date;
  /** The direct link (WebRTC fast path); without it, the mailbox is always used. */
  readonly direct?: DirectLinkPort;
  /** Content-free push (optional): tokens under random slots, and a ping per alert. */
  readonly push?: HearthPushServices;
}

/** A fact a caregiver changed that differs from the patient's own value (patient approves it). */
export interface FactSuggestion {
  readonly id: string;
  readonly value: FactInput | null;
  readonly by: string;
  readonly at: string;
}

export interface SharedAlert extends CircleAlert {
  readonly id: string;
  readonly from: string;
}

export interface HearthValue {
  readonly ready: boolean;
  readonly membership: HearthMembership | null;
  readonly view: CircleView;
  readonly role: CircleRole | null;
  readonly invite: Invite | null;
  readonly pendingJoiner: PendingJoiner | null;
  readonly joining: Joining | null;
  /** The host this device would use right now (rung 2), or null. */
  readonly host: HostInfo | null;
  /** Whether rung 2 is the one in use now (no model here, a host online, the rung allowed). */
  readonly usingFamily: boolean;
  readonly lastChoice: LadderChoice | null;
  /** Relay requests waiting for this device's yes or no (hosting without auto-serve). */
  readonly requests: readonly RelayRequest[];
  readonly suggestions: readonly FactSuggestion[];
  readonly sharedFacts: Readonly<Record<string, FactInput>>;
  readonly sharedResults: Readonly<Record<string, string>>;
  readonly sharedScreening: ScreeningInfo | null;
  /** Daily Pulse as the patient's device shares it (level and worst ratings per day), newest first. */
  readonly sharedPulse: readonly { readonly date: string; readonly day: PulseDay }[];
  readonly alerts: readonly SharedAlert[];
  readonly clinicPhone: string | null;
  /** What the patient shares with the circle right now (both on unless the patient turned one off). */
  readonly sharing: CircleSharing;
  /** Caregiver: facts in this profile that differ from the shared ones. */
  readonly localChanges: number;
  /** Per member: whether this device reaches it directly right now, or through the mailbox. */
  readonly routes: Readonly<Record<string, DirectStatus>>;
  readonly actions: HearthActions;
}

export interface HearthActions {
  create(name: string, deviceName: string): Promise<void>;
  invite(role: Exclude<CircleRole, 'owner'>): Promise<void>;
  admitJoiner(): Promise<void>;
  cancelInvite(): Promise<void>;
  join(code: string, deviceName: string): Promise<JoinError | null>;
  confirmJoin(): void;
  cancelJoin(): void;
  leave(): Promise<void>;
  revoke(deviceId: string): Promise<void>;
  setSettings(patch: Partial<HearthSettings>): Promise<void>;
  answerRequest(id: string, yes: boolean): Promise<void>;
  publishCircleAlert(
    kind: AlertKind,
    messageKey: AlertMessageKey,
    params?: Record<string, string>,
  ): Promise<boolean>;
  dismissAlert(id: string): Promise<void>;
  applySuggestion(id: string): void;
  ignoreSuggestion(id: string): Promise<void>;
  copySharedFacts(): number;
  sendLocalChanges(): Promise<number>;
  setClinicPhone(phone: string): Promise<void>;
  /** Owner: shares these Daily Pulse days (by date); a day no longer listed is withdrawn. */
  sharePulse(days: Readonly<Record<string, PulseDay>>): Promise<void>;
  /** Demo: pairs a simulated family laptop (in this browser) that answers with the demo pack. */
  simulateLaptop(patientName: string, phoneName: string, laptopName: string): Promise<void>;
}

const HearthContext = createContext<HearthValue | null>(null);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const PUBLISH_DELAY_MS = 1_500;

/** Tag of the circle's quiet notifications (a new alert replaces the last one, not a reminder). */
export const HEARTH_NOTIFY_TAG = 'inclusion-hearth';

export function HearthProvider({
  services,
  onOpenAlerts,
  children,
}: {
  services: HearthServices;
  /** A tap on an alert's notification: the UI opens the circle's alerts (Call the clinic). */
  onOpenAlerts?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const session = useSession();
  const patient = usePatient();
  const trials = useTrials();
  const owner = isActive(session) ? session.uid : null;
  const active = patient.profiles.active;
  const { ready: patientReady, isDemo, actions: patientActions } = patient;

  const [hearth, setHearth] = useState<HearthState>(EMPTY_HEARTH);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<CircleView>(EMPTY_VIEW);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [pendingJoiner, setPendingJoiner] = useState<PendingJoiner | null>(null);
  const [joining, setJoining] = useState<Joining | null>(null);
  const [joinConfirmed, setJoinConfirmed] = useState(false);
  const [requests, setRequests] = useState<readonly RelayRequest[]>([]);
  const [lastChoice, setLastChoice] = useState<LadderChoice | null>(null);
  const [routes, setRoutes] = useState<Readonly<Record<string, DirectStatus>>>({});
  const sessionRef = useRef<CircleSession | null>(null);
  const simRef = useRef<CircleSession | null>(null);
  const demoMailbox = useRef<CircleMailboxPort | null>(null);
  /**
   * The open workspace: a new object for every profile or user that opens (the guard). Each async
   * step captures it when it starts and saves only into that same, still-open workspace, so a late
   * pairing, sync or relay result never lands in another profile's vault.
   */
  const wsRef = useRef<{ readonly vault: VaultPort } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const openAlertsRef = useRef(onOpenAlerts);
  openAlertsRef.current = onOpenAlerts;
  const membership = hearth.membership;
  const mRef = useRef(membership);
  mRef.current = membership;

  const depsFor = useCallback(
    (transport: HearthMembership['transport']): CircleDeps => ({
      crypto: services.crypto,
      mailbox:
        transport === 'DEMO' ? (demoMailbox.current ??= services.demoMailbox()) : services.mailbox,
      now: services.now,
    }),
    [services],
  );

  // ---- load the open profile's circle from its own vault ----
  useEffect(() => {
    if (!owner || !patientReady) return;
    let live = true;
    const v = services.openVault(profileOwner(owner, active));
    const ws = { vault: v };
    wsRef.current = ws;
    void v
      .get(HEARTH_KEY)
      .catch(() => undefined)
      .then((raw) => {
        if (!live) return;
        setHearth(parseHearth(raw));
        setLoaded(true);
      });
    return () => {
      live = false;
      if (wsRef.current === ws) wsRef.current = null;
      setLoaded(false);
      setHearth(EMPTY_HEARTH);
      setView(EMPTY_VIEW);
      setInvite(null);
      setPendingJoiner(null);
      setJoining(null);
      setRequests([]);
    };
  }, [owner, active, patientReady, services]);

  const save = useCallback(
    (m: HearthMembership | null, ws: { readonly vault: VaultPort } | null): boolean => {
      // Started in another (or a closed) workspace: drop it.
      if (ws === null || ws !== wsRef.current) return false;
      setHearth({ v: 1, membership: m });
      // The demo's simulated laptop lives in this tab only: its circle is never stored.
      if (m?.transport !== 'DEMO')
        void ws.vault.set(HEARTH_KEY, { v: 1, membership: m }).catch(() => undefined);
      return true;
    },
    [],
  );

  // ---- the open circle: watch it, keep the view, answer relay requests ----
  const circleKey = membership ? `${membership.transport}:${membership.deviceId}` : null;
  useEffect(() => {
    const m = mRef.current;
    if (!circleKey || !m) return;
    const ws = wsRef.current;
    const s = openCircleSession(
      depsFor(m.transport),
      m,
      {
        onMembership: (next) => save(next, ws),
        onView: setView,
        onRequest: (r) => setRequests((q) => (q.some((x) => x.id === r.id) ? q : [...q, r])),
      },
      // The demo's two devices share this browser: a local link, no STUN lookup.
      { port: services.direct, stun: m.transport !== 'DEMO', onStatus: setRoutes },
    );
    sessionRef.current = s;
    return () => {
      s.close();
      sessionRef.current = null;
      setView(EMPTY_VIEW);
      setRoutes({});
    };
  }, [circleKey, depsFor, save, services.direct]);

  // ---- hosting: lend this device's on-device model ----
  const deviceReady =
    patient.device.availability === 'available' && membership?.settings.simulateNoModel !== true;
  const hosting = membership?.settings.host === true && deviceReady;
  useEffect(() => {
    const s = sessionRef.current;
    if (!s || !circleKey) return;
    void s.advertise(hosting).catch(() => undefined);
  }, [hosting, circleKey, membership?.settings.autoServe]);

  const hostModel = useCallback(
    async (req: RelayRequest) => services.device.readText(req.prompt, JUDGE_RESPONSE_SCHEMA),
    [services],
  );
  // The on-device audit of a relayed batch, on this device only (as the requester would run it).
  const hostAudit = useCallback(
    async (prompt: string) => services.device.readText(prompt, AUDIT_RESPONSE_SCHEMA),
    [services],
  );
  // Auto-serve, or wait for the person's yes; a device that cannot host says so.
  useEffect(() => {
    const s = sessionRef.current;
    const m = mRef.current;
    if (!s || !m || requests.length === 0) return;
    const ready = requests.filter(() => !hosting || m.settings.autoServe);
    if (ready.length === 0) return;
    setRequests((q) => q.filter((r) => !ready.includes(r)));
    for (const r of ready)
      void s.serve(r, hosting ? 'OK' : 'UNAVAILABLE', hostModel, hostAudit).catch(() => undefined);
  }, [requests, hosting, hostModel, hostAudit]);

  // ---- the ladder router for PatientProvider ----
  const host = useMemo(
    () =>
      membership ? pickHost(view.caps, view.members, membership.deviceId, services.now()) : null,
    [membership, view, services],
  );
  const hostRef = useRef(host);
  hostRef.current = host;
  useEffect(() => {
    if (!circleKey) {
      patientActions.setJudgeRouter(null);
      return;
    }
    const router: JudgeRouter = {
      handlesDemoPack: isDemo && mRef.current?.transport === 'DEMO',
      judge: (summary, batch, mode, local) =>
        ladderJudge(
          {
            deviceReady: async () =>
              mRef.current?.settings.simulateNoModel !== true &&
              (await services.device.availability().catch(() => 'unavailable')) === 'available',
            familyAllowed: () => mRef.current?.settings.familyRelay !== false,
            host: () => hostRef.current,
            relay: async (h, prompt, b, audits) => {
              const s = sessionRef.current;
              return s ? s.relay(h, prompt, b, audits) : { status: 'UNAVAILABLE' };
            },
            onChoice: setLastChoice,
          },
          local,
        )(summary, batch, mode),
    };
    patientActions.setJudgeRouter(router);
    return () => patientActions.setJudgeRouter(null);
  }, [circleKey, isDemo, patientActions, services]);

  // ---- owner (and caregiver) sharing: facts, results, screening summary ----
  const facts = useMemo(() => engineFacts(patient.state.facts), [patient.state.facts]);
  const role = membership?.keys.role ?? null;
  const share = membership?.settings.share !== false;
  // The patient's switches: tell the circle, and withdraw what a switch that is off still shares.
  const sharingKey = membership ? JSON.stringify(sharingWrites(membership)) : '[]';
  useEffect(() => {
    const s = sessionRef.current;
    const m = mRef.current;
    if (!s || !m || sharingKey === '[]') return;
    void (async () => {
      for (const w of sharingWrites(m)) await s.publish(w.kind, w.fields);
    })().catch(() => undefined);
  }, [sharingKey, circleKey]);
  useEffect(() => {
    const s = sessionRef.current;
    const m = mRef.current;
    if (!s || !m || role !== 'owner' || !share) return;
    const timer = setTimeout(() => {
      const fields: Record<string, unknown> = {};
      for (const [id, f] of Object.entries(facts)) fields[id] = f;
      for (const id of Object.keys(m.own.facts ?? {})) if (!(id in facts)) fields[id] = null;
      const results: Record<string, unknown> = {};
      const trialsNow = patient.insights?.results.trials ?? [];
      for (const tr of trialsNow) if (tr.group !== 'NOT_A_MATCH') results[tr.nctId] = tr.group;
      for (const id of Object.keys(m.own.results ?? {})) if (!(id in results)) results[id] = null;
      const last = patient.state.lastScreening;
      // Checked again at each write's turn: a switch turned off meanwhile wins.
      const on = (x: HearthMembership) => x.settings.share;
      void (async () => {
        if (!same(lwwValues(m.own.facts ?? {}), facts)) await s.publish('facts', fields, on);
        const liveResults = Object.fromEntries(
          Object.entries(results).filter(([, v]) => v !== null),
        );
        if (!same(lwwValues(m.own.results ?? {}), liveResults))
          await s.publish('results', results, on);
        if (last) {
          const info: ScreeningInfo = {
            at: last.at.length === 24 ? last.at : new Date(last.at).toISOString(),
            trials: last.trials,
            possible: trialsNow.filter((x) => x.group === 'POSSIBLE_MATCH').length,
            conversation: trialsNow.filter((x) => x.group === 'NEEDS_CONVERSATION').length,
            unknown: last.unknown,
            rung:
              (last.judgedOnFamily ?? 0) > 0
                ? 'FAMILY_DEVICE'
                : last.judgedInCloud > 0
                  ? 'CLOUD'
                  : last.judgedOnDevice > 0
                    ? 'THIS_DEVICE'
                    : 'RULES_ONLY',
          };
          if (!same(m.own.screening?.last?.v, info))
            await s.publish('screening', { last: info }, on);
        }
      })().catch(() => undefined);
    }, PUBLISH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [facts, patient.insights, patient.state.lastScreening, role, share, circleKey]);

  // ---- what the circle shares, as this device sees it ----
  const merged = view.merged;
  const sharedFacts = useMemo(
    () => lwwValues((merged.facts ?? {}) as LwwMap<FactInput>),
    [merged.facts],
  );
  const sharedResults = useMemo(
    () => lwwValues((merged.results ?? {}) as LwwMap<string>),
    [merged.results],
  );
  const sharedScreening = screeningOf(merged.screening?.last?.v) ?? null;
  const sharedPulse = useMemo(
    () => sharedPulseDays(lwwValues((merged.pulse ?? {}) as LwwMap<unknown>)),
    [merged.pulse],
  );
  const clinicPhone =
    typeof merged.circle?.clinicPhone?.v === 'string' ? merged.circle.clinicPhone.v : null;
  const sharing = useMemo(() => circleSharing(merged.circle), [merged.circle]);
  const alerts = useMemo(() => {
    const out: SharedAlert[] = [];
    for (const [id, f] of Object.entries(merged.alerts ?? {})) {
      const a = parseAlert(f.v);
      if (a) out.push({ ...a, id, from: view.members[f.by]?.name ?? '' });
    }
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }, [merged.alerts, view.members]);

  // Owner: caregiver changes that differ from the patient's own facts, for approval.
  const suggestions = useMemo(() => {
    if (role !== 'owner' || !membership) return [];
    const out: FactSuggestion[] = [];
    for (const [id, f] of Object.entries(merged.facts ?? {})) {
      if (f.by === membership.deviceId) continue;
      const mine = membership.own.facts?.[id];
      if (mine && mine.at >= f.at) continue;
      if (same(f.v, facts[id] ?? null)) continue;
      out.push({
        id,
        value: f.v as FactInput | null,
        by: view.members[f.by]?.name ?? '',
        at: f.at,
      });
    }
    return out;
  }, [role, membership, merged.facts, facts, view.members]);

  // Caregiver: facts this profile holds that differ from what the circle shares.
  const localChanges = useMemo(() => {
    if (role !== 'caregiver') return {};
    const out: Record<string, FactInput> = {};
    for (const [id, f] of Object.entries(facts)) if (!same(f, sharedFacts[id])) out[id] = f;
    return out;
  }, [role, facts, sharedFacts]);

  // ---- quiet notifications for new alerts (generic text on the lock screen) ----
  useEffect(() => {
    const m = mRef.current;
    const s = sessionRef.current;
    if (!m || !s) return;
    const fresh = alerts.filter(
      (a) => !m.seenAlerts.includes(a.id) && merged.alerts?.[a.id]?.by !== m.deviceId,
    );
    if (fresh.length === 0) return;
    services.notifier.show(t('hearth.notifyTitle'), t('hearth.notifyBody', { name: m.keys.name }), {
      tag: HEARTH_NOTIFY_TAG,
      onClick: () => openAlertsRef.current?.(),
    });
    void s.update((x) => ({
      ...x,
      seenAlerts: [...x.seenAlerts, ...fresh.map((a) => a.id)].slice(-SEEN_ALERTS_MAX),
    }));
  }, [alerts, merged.alerts, services, t]);

  // ---- pairing: owner watches for the joiner's answer; joiner waits for the welcome ----
  useEffect(() => {
    const m = mRef.current;
    if (!invite || !m) return;
    const deps = depsFor(m.transport);
    return deps.mailbox.watch(invite.pairId, 'hearthPair', null, (items) => {
      void readAnswer(deps, m, invite, items).then((j) => j && setPendingJoiner(j));
    });
  }, [invite, depsFor]);

  useEffect(() => {
    if (!joining || !joinConfirmed) return;
    const deps = depsFor('CLOUD');
    const ws = wsRef.current;
    return deps.mailbox.watch(joining.pairId, 'hearthPair', null, (items) => {
      void readWelcome(deps, joining, items).then((m) => {
        if (!m || ws !== wsRef.current) return;
        setJoining(null);
        setJoinConfirmed(false);
        save(m, ws);
      });
    });
  }, [joining, joinConfirmed, depsFor, save]);

  // ---- actions ----
  const actions: HearthActions = {
    async create(name, deviceName) {
      const deps = depsFor('CLOUD');
      const n = cleanName(name);
      const d = cleanName(deviceName);
      if (!n || !d) return;
      const ws = wsRef.current;
      save(await announce(deps, await createCircle(deps, n, d)), ws);
    },
    async invite(r) {
      const m = mRef.current;
      if (!m || m.keys.role !== 'owner') return;
      setPendingJoiner(null);
      setInvite(await startInvite(depsFor(m.transport), m, r));
    },
    async admitJoiner() {
      const s = sessionRef.current;
      const m = mRef.current;
      if (!s || !m || !invite || !pendingJoiner) return;
      const inv = invite;
      const j = pendingJoiner;
      await s.mutate((x) => admit(depsFor(m.transport), x, inv, j));
      setInvite(null);
      setPendingJoiner(null);
    },
    async cancelInvite() {
      const m = mRef.current;
      if (invite && m) await cancelInvite(depsFor(m.transport), invite);
      setInvite(null);
      setPendingJoiner(null);
    },
    async join(code, deviceName) {
      const d = cleanName(deviceName);
      if (!d) return 'NOT_FOUND';
      const out = await answerInvite(depsFor('CLOUD'), code, d);
      if (typeof out === 'string') return out;
      setJoining(out);
      return null;
    },
    confirmJoin: () => setJoinConfirmed(true),
    cancelJoin: () => {
      if (joining) void depsFor('CLOUD').mailbox.remove(joining.pairId, 'hearthPair', 'answer');
      setJoining(null);
      setJoinConfirmed(false);
    },
    async leave() {
      const ws = wsRef.current;
      const m = mRef.current;
      if (!m) return;
      await forgetPush(services.crypto, services.push, m).catch(() => undefined);
      await leave(depsFor(m.transport), m).catch(() => undefined);
      simRef.current?.close();
      simRef.current = null;
      save(null, ws);
    },
    async revoke(deviceId) {
      await sessionRef.current?.revoke(deviceId);
    },
    async setSettings(patch) {
      await sessionRef.current?.update((m) => ({ ...m, settings: { ...m.settings, ...patch } }));
    },
    async answerRequest(id, yes) {
      const s = sessionRef.current;
      const r = requests.find((x) => x.id === id);
      if (!s || !r) return;
      setRequests((q) => q.filter((x) => x.id !== id));
      await s.serve(r, yes && hosting ? 'OK' : 'DECLINED', hostModel, hostAudit);
    },
    async publishCircleAlert(kind, messageKey, params = {}) {
      const s = sessionRef.current;
      const m = mRef.current;
      if (!s || !m || m.keys.role === 'viewer') return false;
      const id = services.crypto.randomId().slice(0, 16);
      await s.publish('alerts', {
        [id]: { kind, key: messageKey, params, at: services.now().toISOString() },
      });
      void pingCircle(services.crypto, services.push, m).catch(() => undefined);
      return true;
    },
    async dismissAlert(id) {
      await sessionRef.current?.update((m) => ({
        ...m,
        dismissedAlerts: [...(m.dismissedAlerts ?? []), id].slice(-SEEN_ALERTS_MAX),
      }));
    },
    applySuggestion(id) {
      const sug = suggestions.find((x) => x.id === id);
      if (!sug) return;
      if (sug.value === null) patientActions.remove(id);
      else patientActions.setFact(id, sug.value);
    },
    async ignoreSuggestion(id) {
      // Re-asserting the patient's own value (newer) settles it; with sharing off (checked at the
      // write's turn), a newer tombstone does, so "Keep mine" never shares the patient's value.
      const s = sessionRef.current;
      if (!s) return;
      await s.publish('facts', { [id]: facts[id] ?? null }, (x) => x.settings.share);
      await s.publish('facts', { [id]: null }, (x) => !x.settings.share);
    },
    copySharedFacts() {
      const entries = Object.entries(sharedFacts);
      for (const [id, f] of entries) if (!same(facts[id], f)) patientActions.setFact(id, f);
      return entries.length;
    },
    async sendLocalChanges() {
      const s = sessionRef.current;
      const n = Object.keys(localChanges).length;
      if (!s || n === 0) return 0;
      await s.publish('facts', localChanges);
      return n;
    },
    async setClinicPhone(phone) {
      await sessionRef.current?.publish('circle', { clinicPhone: phone.trim() || null });
    },
    async sharePulse(days) {
      const s = sessionRef.current;
      const m = mRef.current;
      if (!s || !m || m.keys.role !== 'owner' || m.settings.sharePulse === false) return;
      const current = lwwValues(m.own.pulse ?? {});
      const fields: Record<string, unknown> = {};
      for (const [date, day] of Object.entries(days))
        if (!same(current[date], day)) fields[date] = day;
      for (const date of Object.keys(current)) if (!(date in days)) fields[date] = null;
      if (Object.keys(fields).length > 0)
        await s.publish('pulse', fields, (x) => x.settings.sharePulse);
    },
    async simulateLaptop(patientName, phoneName, laptopName) {
      if (!isDemo) return;
      const ws = wsRef.current;
      simRef.current?.close();
      demoMailbox.current = services.demoMailbox();
      const deps = depsFor('DEMO');
      let m = await announce(deps, await createCircle(deps, patientName, phoneName, 'DEMO'));
      m = { ...m, settings: { ...m.settings, simulateNoModel: true } };
      // The laptop pairs for real (code, answer, SAS, welcome), only inside this browser.
      const inv = await startInvite(deps, m, 'caregiver');
      const j = await answerInvite(deps, inv.code, laptopName);
      if (typeof j === 'string') return;
      const items = await new Promise<readonly MailItem[]>((resolve) => {
        const stop = deps.mailbox.watch(inv.pairId, 'hearthPair', null, (x) => {
          if (x.some((i) => i.id === 'answer')) {
            stop();
            resolve(x);
          }
        });
      });
      const pending = await readAnswer(deps, m, inv, items);
      if (!pending || pending.sas !== j.sas) return;
      m = await admit(deps, m, inv, pending);
      const welcome = await new Promise<readonly MailItem[]>((resolve) => {
        const stop = deps.mailbox.watch(inv.pairId, 'hearthPair', null, (x) => {
          if (x.some((i) => i.id === 'welcome')) {
            stop();
            resolve(x);
          }
        });
      });
      const laptop = await readWelcome(deps, j, welcome, 'DEMO');
      if (!laptop) return;
      // The prepared answers for the synthetic patient: what "Ana's laptop" answers with when this
      // browser has no on-device model itself.
      const bundleVersion = trials.status === 'ready' ? trials.bundle.version : null;
      const pack =
        bundleVersion === null
          ? null
          : parseDemoPack(await services.demoPack(bundleVersion).catch(() => null));
      const verdicts =
        packVerdicts(
          pack,
          patient.state.sampleId,
          facts,
          bundleVersion,
          services.now(),
          localIsoDate(services.now()),
        ) ?? {};
      const sim: CircleSession = openCircleSession(
        deps,
        laptop,
        {
          onMembership: () => undefined,
          onView: () => undefined,
          onRequest: (r) =>
            void (async () => {
              // With this browser's model, the laptop answers and audits with it; otherwise it
              // answers from the prepared pack (answers computed in advance, not audited here).
              const live = (await services.device.availability().catch(() => null)) === 'available';
              await sim.serve(
                r,
                'OK',
                async (req) =>
                  live
                    ? services.device.readText(req.prompt, JUDGE_RESPONSE_SCHEMA)
                    : packReply(req.prompt, req, (q) => verdicts[q]),
                live ? hostAudit : undefined,
              );
            })(),
        },
        { port: services.direct, stun: false },
      );
      await sim.publish('caps', {
        device: { name: laptop.deviceName, pub: laptop.device.pub, canHost: true, autoServe: true },
      });
      if (!save(m, ws)) {
        sim.close();
        return;
      }
      simRef.current = sim;
    },
  };

  useEffect(
    () => () => {
      simRef.current?.close();
      simRef.current = null;
    },
    [owner, active],
  );

  const usingFamily =
    membership !== null && !deviceReady && membership.settings.familyRelay && host !== null;

  const value: HearthValue = {
    ready: loaded,
    membership,
    view,
    role,
    invite,
    pendingJoiner,
    joining,
    host,
    usingFamily,
    lastChoice,
    requests: hosting && !membership?.settings.autoServe ? requests : [],
    suggestions,
    sharedFacts,
    sharedResults,
    sharedScreening,
    sharedPulse,
    alerts,
    clinicPhone,
    sharing,
    localChanges: Object.keys(localChanges).length,
    routes,
    actions,
  };
  return (
    <HearthContext.Provider value={value}>
      <HearthPushHost
        services={services.push}
        crypto={services.crypto}
        membership={membership}
        setSettings={actions.setSettings}
      >
        {children}
      </HearthPushHost>
    </HearthContext.Provider>
  );
}

export function useHearth(): HearthValue {
  const v = useContext(HearthContext);
  if (!v) throw new Error('useHearth must be used inside <HearthProvider>.');
  return v;
}

/** The circle, or null outside a HearthProvider (screens that render without one). */
export const useHearthOptional = (): HearthValue | null => useContext(HearthContext);

/**
 * The integration point for other features (Daily Pulse's red flag): publishes a generic alert to
 * the open circle. The lock screen only ever shows the quiet text; the message key is resolved in
 * each member's app. Resolves false when there is no circle or this device can't raise alerts.
 */
export function useCircleAlerts(): {
  publishCircleAlert: HearthActions['publishCircleAlert'];
} {
  const h = useContext(HearthContext);
  return { publishCircleAlert: h ? h.actions.publishCircleAlert : async () => false };
}

export type { MemberInfo };
