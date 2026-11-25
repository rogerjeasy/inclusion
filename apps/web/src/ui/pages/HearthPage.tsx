// Hearth, the family circle (PRV-14): start or join a circle, pair a device with a code or QR and
// a six-number check, see who is in it, share and review facts and results, alerts with a
// "Call the clinic" button, and lend or borrow on-device AI. Everything shared is end-to-end
// encrypted; the page shows what the circle holds as this device can read it.
import { useEffect, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import {
  codeFromFragment,
  formatPairCode,
  joinFragment,
  normalizePairCode,
  PULSE_SHARE_DAYS,
  useHearth,
  usePatient,
  usePreferences,
  type CircleRole,
  type FactInput,
  type MessageKey,
} from '../../application';
import { Alert, Button, buttonClass, Icon, SelectField, TextField } from '../components';
import { QrCode } from '../components/hearth/QrCode';
import { HearthPushCard } from '../components/hearth/HearthPushCard';
import { PrivacyLadder } from '../components/hearth/PrivacyLadder';
import { GroupPill, PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { factLabel, formatFactValue } from '../lib/facts';
import { formatDate, formatNumber } from '../lib/format';
import { useScrollToHash } from '../hooks/useScrollToHash';
import { PATHS } from '../routing/paths';

/** A local date and time (alerts and the relay log happen in the person's own time zone). */
const when = (language: string, iso: string): string =>
  new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );

export function HearthPage() {
  const { t } = usePreferences();
  const hearth = useHearth();
  const patient = usePatient();
  const { membership, actions } = hearth;
  const [notice, setNotice] = useState<string | null>(null);
  const profile = patient.profiles.list.find((p) => p.id === patient.profiles.active);
  // A tap on an alert's notification lands here at #alerts (the Call the clinic button).
  useScrollToHash();

  return (
    <PatientShell>
      <PageHeader eyebrow={t('hearth.eyebrow')} title={t('hearth.title')} lede={t('hearth.lede')} />
      <p className="fine-print muted">
        {t('hearth.profileNote', { name: profile?.label ?? t('hearth.profileSelf') })}
      </p>
      {patient.isDemo && !membership && (
        <section className="card stack stack--sm">
          <p>{t('hearth.demoNote')}</p>
          <div>
            <Button
              onClick={() =>
                void actions.simulateLaptop(
                  t('hearth.demoPatient'),
                  t('hearth.demoPhone'),
                  t('hearth.demoLaptop'),
                )
              }
            >
              <Icon name="monitor" />
              {t('hearth.demoSimulate')}
            </Button>
          </div>
        </section>
      )}
      {membership?.settings.simulateNoModel && <Alert>{t('hearth.demoNoModel')}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      {!hearth.ready ? null : hearth.joining ? (
        <JoiningCard />
      ) : !membership ? (
        <div className="grid">
          <StartCard />
          <JoinCard />
        </div>
      ) : (
        <>
          <CircleCard onNotice={setNotice} />
          {membership.keys.role === 'owner' && <InviteCard />}
          {membership.keys.role === 'owner' && <ShareCard />}
          <AlertsCard onNotice={setNotice} />
          <HearthPushCard />
          {membership.keys.role === 'owner' && <SuggestionsCard />}
          {membership.keys.role !== 'owner' && membership.keys.role !== 'viewer' && (
            <SharedCard onNotice={setNotice} />
          )}
          <RelayCard />
          <PrivacyLadder />
          <RelayLog />
          <div>
            <Button
              variant="ghost"
              onClick={() => {
                if (window.confirm(t('hearth.leaveConfirm'))) void actions.leave();
              }}
            >
              {t('hearth.leave')}
            </Button>
          </div>
        </>
      )}
      <p className="fine-print muted">{t('hearth.careTeam')}</p>
    </PatientShell>
  );
}

function StartCard() {
  const { t } = usePreferences();
  const { actions } = useHearth();
  const [name, setName] = useState('');
  const [device, setDevice] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    void actions.create(name, device).finally(() => setBusy(false));
  };
  return (
    <form className="card stack stack--sm" onSubmit={submit} aria-labelledby="start-title">
      <h2 id="start-title" className="title-lg cluster cluster--sm">
        <Icon name="heart" />
        {t('hearth.startTitle')}
      </h2>
      <p className="muted">{t('hearth.startBody')}</p>
      <TextField
        label={t('hearth.createName')}
        hint={t('hearth.createNameHint')}
        value={name}
        maxLength={40}
        required
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label={t('hearth.createDevice')}
        hint={t('hearth.createDeviceHint')}
        value={device}
        maxLength={40}
        required
        onChange={(e) => setDevice(e.target.value)}
      />
      <div>
        <Button type="submit" busy={busy}>
          {t('hearth.create')}
        </Button>
      </div>
    </form>
  );
}

function JoinCard() {
  const { t } = usePreferences();
  const { actions } = useHearth();
  const { hash } = useLocation();
  const [code, setCode] = useState(() => formatPairCode(codeFromFragment(hash) ?? ''));
  const [device, setDevice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const c = normalizePairCode(code);
    if (!c) {
      setError(t('hearth.joinNotFound'));
      return;
    }
    setBusy(true);
    setError(null);
    void actions
      .join(c, device)
      .then(
        (err) =>
          err && setError(t(err === 'EXPIRED' ? 'hearth.joinExpired' : 'hearth.joinNotFound')),
      )
      .catch(() => setError(t('hearth.joinNotFound')))
      .finally(() => setBusy(false));
  };
  return (
    <form id="join" className="card stack stack--sm" onSubmit={submit} aria-labelledby="join-title">
      <h2 id="join-title" className="title-lg cluster cluster--sm">
        <Icon name="link" />
        {t('hearth.joinTitle')}
      </h2>
      <p className="muted">{t('hearth.joinBody')}</p>
      <TextField
        label={t('hearth.joinCode')}
        value={code}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        required
        error={error ?? undefined}
        onChange={(e) => setCode(e.target.value)}
      />
      <TextField
        label={t('hearth.createDevice')}
        hint={t('hearth.createDeviceHint')}
        value={device}
        maxLength={40}
        required
        onChange={(e) => setDevice(e.target.value)}
      />
      <div>
        <Button type="submit" busy={busy}>
          {t('hearth.join')}
        </Button>
      </div>
    </form>
  );
}

function Sas({ digits }: { digits: string }) {
  const { t } = usePreferences();
  return (
    <p className="sas" aria-label={`${t('hearth.sasLabel')}: ${digits.split('').join(' ')}`}>
      {digits}
    </p>
  );
}

function JoiningCard() {
  const { t } = usePreferences();
  const { joining, actions } = useHearth();
  const [confirmed, setConfirmed] = useState(false);
  if (!joining) return null;
  return (
    <section className="card stack stack--sm" aria-labelledby="sas-title">
      <h2 id="sas-title" className="title-lg">
        {t('hearth.sasTitle')}
      </h2>
      <p>{t('hearth.sasBody')}</p>
      <Sas digits={joining.sas} />
      {confirmed ? (
        <p role="status" className="muted">
          {t('hearth.joinWaiting')}
        </p>
      ) : (
        <div className="cluster cluster--sm">
          <Button
            onClick={() => {
              setConfirmed(true);
              actions.confirmJoin();
            }}
          >
            {t('hearth.sasMatch')}
          </Button>
          <Button variant="ghost" onClick={actions.cancelJoin}>
            {t('hearth.sasNoMatch')}
          </Button>
        </div>
      )}
    </section>
  );
}

function CircleCard({ onNotice }: { onNotice: (s: string) => void }) {
  const { t } = usePreferences();
  const { membership, view, routes, actions } = useHearth();
  if (!membership) return null;
  const role = membership.keys.role;
  const members = Object.entries(view.members);
  const anyRoute = Object.keys(routes).length > 0;
  return (
    <section className="card stack stack--sm" aria-labelledby="circle-title">
      <h2 id="circle-title" className="title-lg cluster cluster--sm">
        <Icon name="people" />
        {t('hearth.circleOf', { name: membership.keys.name })}
      </h2>
      <p>
        {t('hearth.yourRole', { role: t(`hearth.roles.${role}`) })} ·{' '}
        <span className="muted">{t(`hearth.roleBody.${role}`)}</span>
      </p>
      <h3 className="title-md">{t('hearth.membersTitle')}</h3>
      <ul className="stack stack--sm" role="list">
        {members.map(([id, m]) => (
          <li key={id} className="cluster cluster--sm hearth-member">
            <Icon name={m.role === 'owner' ? 'user' : 'heart'} />
            <strong>{m.name}</strong>
            <span className="chip">{t(`hearth.roles.${m.role}`)}</span>
            {id === membership.deviceId && <span className="chip">{t('hearth.thisDevice')}</span>}
            {view.caps[id]?.canHost && (
              <span className="chip">
                <Icon name="sparkles" />
                {t('hearth.lendsAi')}
              </span>
            )}
            {routes[id] && (
              <span className="chip" data-route={routes[id]}>
                <Icon name={routes[id] === 'MAILBOX' ? 'mail' : 'link'} />
                {t(`hearthDirect.route.${routes[id]}`)}
              </span>
            )}
            {role === 'owner' && id !== membership.deviceId && (
              <Button
                variant="ghost"
                onClick={() => {
                  if (!window.confirm(t('hearth.revokeConfirm', { name: m.name }))) return;
                  void actions
                    .revoke(id)
                    .then(() => onNotice(t('hearth.revokeDone', { name: m.name })));
                }}
              >
                {t('hearth.revoke')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {anyRoute && <p className="fine-print muted">{t('hearthDirect.routeHint')}</p>}
    </section>
  );
}

function InviteCard() {
  const { t, language } = usePreferences();
  const { invite, pendingJoiner, actions } = useHearth();
  const [role, setRole] = useState<Exclude<CircleRole, 'owner'>>('caregiver');
  const link =
    invite && typeof location !== 'undefined'
      ? `${location.origin}${PATHS.circleJoin}${joinFragment(invite.code)}`
      : '';
  return (
    <section className="card stack stack--sm" aria-labelledby="invite-title">
      <h2 id="invite-title" className="title-lg cluster cluster--sm">
        <Icon name="key" />
        {t('hearth.inviteTitle')}
      </h2>
      {!invite ? (
        <>
          <SelectField
            label={t('hearth.inviteRole')}
            value={role}
            onChange={setRole}
            options={[
              {
                value: 'caregiver',
                label: `${t('hearth.roles.caregiver')}: ${t('hearth.roleBody.caregiver')}`,
              },
              {
                value: 'viewer',
                label: `${t('hearth.roles.viewer')}: ${t('hearth.roleBody.viewer')}`,
              },
            ]}
          />
          <div>
            <Button onClick={() => void actions.invite(role)}>{t('hearth.invite')}</Button>
          </div>
        </>
      ) : pendingJoiner ? (
        <div className="stack stack--sm" role="alertdialog" aria-labelledby="owner-sas-title">
          <h3 id="owner-sas-title" className="title-md">
            {t('hearth.sasTitle')}
          </h3>
          <p>{t('hearth.sasOwnerBody', { name: pendingJoiner.name })}</p>
          <Sas digits={pendingJoiner.sas} />
          <div className="cluster cluster--sm">
            <Button onClick={() => void actions.admitJoiner()}>{t('hearth.sasMatch')}</Button>
            <Button variant="ghost" onClick={() => void actions.cancelInvite()}>
              {t('hearth.sasNoMatch')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="stack stack--sm">
          <p>{t('hearth.inviteHow')}</p>
          <div className="hearth-invite">
            <QrCode text={link} label={t('hearth.inviteCode')} />
            <div className="stack stack--sm">
              <span className="fine-print muted">{t('hearth.inviteCode')}</span>
              <code className="pair-code">{formatPairCode(invite.code)}</code>
              <span className="fine-print muted">
                {t('hearth.inviteExpires', {
                  time: new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(
                    new Date(invite.expiresAt),
                  ),
                })}
              </span>
            </div>
          </div>
          <div>
            <Button variant="ghost" onClick={() => void actions.cancelInvite()}>
              {t('hearth.inviteCancel')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

function AlertsCard({ onNotice }: { onNotice: (s: string) => void }) {
  const { t, language } = usePreferences();
  const { membership, alerts, clinicPhone, actions } = useHearth();
  const [phone, setPhone] = useState('');
  useEffect(() => setPhone(clinicPhone ?? ''), [clinicPhone]);
  if (!membership) return null;
  const dismissed = membership.dismissedAlerts ?? [];
  const visible = alerts.filter((a) => !dismissed.includes(a.id)).slice(0, 5);
  const isOwner = membership.keys.role === 'owner';
  return (
    <section className="card stack stack--sm" aria-labelledby="alerts-title" id="alerts">
      <h2 id="alerts-title" className="title-lg cluster cluster--sm">
        <Icon name="bell" />
        {t('hearth.alertsTitle')}
      </h2>
      {visible.length === 0 ? (
        <p className="muted">{t('hearth.alertsEmpty')}</p>
      ) : (
        <ul className="stack stack--sm" role="list">
          {visible.map((a) => (
            <li key={a.id} className="confirm-box stack stack--sm">
              <strong>{t(a.key, { name: a.params.name ?? membership.keys.name })}</strong>
              <span className="fine-print muted">
                {t('hearth.alertFrom', {
                  name: a.from || membership.keys.name,
                  time: when(language, a.at),
                })}
              </span>
              <div className="cluster cluster--sm">
                {clinicPhone ? (
                  <a
                    className={buttonClass({ variant: 'primary' })}
                    href={`tel:${clinicPhone.replace(/[^+0-9]/g, '')}`}
                  >
                    <Icon name="stethoscope" />
                    {t('hearth.callClinic')}
                  </a>
                ) : (
                  <span className="fine-print">{t('hearth.noClinicPhone')}</span>
                )}
                <Button variant="ghost" onClick={() => void actions.dismissAlert(a.id)}>
                  {t('hearth.dismiss')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {isOwner && (
        <form
          className="cluster cluster--sm hearth-phone"
          onSubmit={(e) => {
            e.preventDefault();
            void actions.setClinicPhone(phone);
          }}
        >
          <TextField
            label={t('hearth.clinicPhone')}
            type="tel"
            value={phone}
            maxLength={24}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            {t('hearth.save')}
          </Button>
        </form>
      )}
      {membership.keys.role !== 'viewer' && (
        <div>
          <Button
            variant="secondary"
            onClick={() =>
              void actions
                .publishCircleAlert('TEST', 'hearth.alertMsg.test', { name: membership.keys.name })
                .then((ok) => ok && onNotice(t('hearth.testSent')))
            }
          >
            {t('hearth.sendTest')}
          </Button>
        </div>
      )}
    </section>
  );
}

function FactValue({ id, value }: { id: string; value: FactInput | null }) {
  const { t, language } = usePreferences();
  return <>{value ? formatFactValue(t, language, id, value) : '—'}</>;
}

function SuggestionsCard() {
  const { t } = usePreferences();
  const { suggestions, actions } = useHearth();
  if (suggestions.length === 0) return null;
  return (
    <section className="card stack stack--sm" aria-labelledby="suggest-title">
      <h2 id="suggest-title" className="title-lg cluster cluster--sm">
        <Icon name="checklist" />
        {t('hearth.suggestTitle')}
      </h2>
      <ul className="stack stack--sm" role="list">
        {suggestions.map((s) => (
          <li key={s.id} className="stack stack--sm">
            <span>
              {t(s.value === null ? 'hearth.suggestRemoved' : 'hearth.suggestItem', {
                name: s.by,
                fact: factLabel(t, s.id),
              })}{' '}
              <strong>
                <FactValue id={s.id} value={s.value} />
              </strong>
            </span>
            <div className="cluster cluster--sm">
              <Button onClick={() => actions.applySuggestion(s.id)}>
                {t('hearth.suggestApply')}
              </Button>
              <Button variant="ghost" onClick={() => void actions.ignoreSuggestion(s.id)}>
                {t('hearth.suggestIgnore')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Owner: what the circle sees. Off withdraws what was shared; alerts always go. */
function ShareCard() {
  const { t, language } = usePreferences();
  const { membership, actions } = useHearth();
  if (!membership) return null;
  const s = membership.settings;
  return (
    <section className="card stack stack--sm" aria-labelledby="share-title">
      <h2 id="share-title" className="title-lg cluster cluster--sm">
        <Icon name="eye" />
        {t('hearth.shareTitle')}
      </h2>
      <p className="muted">{t('hearth.shareBody')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={s.share}
          onChange={(e) => void actions.setSettings({ share: e.target.checked })}
        />
        <span>{t('hearth.shareRecords')}</span>
      </label>
      <p className="fine-print muted">{t('hearth.shareRecordsBody')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={s.sharePulse}
          onChange={(e) => void actions.setSettings({ sharePulse: e.target.checked })}
        />
        <span>{t('hearth.sharePulse')}</span>
      </label>
      <p className="fine-print muted">
        {t('hearth.sharePulseBody', { days: formatNumber(language, PULSE_SHARE_DAYS) })}
      </p>
      <p className="fine-print muted">{t('hearth.shareOffNote')}</p>
      <p className="fine-print">{t('hearth.shareAlertsNote')}</p>
    </section>
  );
}

function SharedCard({ onNotice }: { onNotice: (s: string) => void }) {
  const { t, language } = usePreferences();
  const {
    membership,
    sharedFacts,
    sharedResults,
    sharedScreening,
    sharedPulse: pulseDays,
    sharing,
    localChanges,
    actions,
  } = useHearth();
  const { programsById } = usePatient();
  if (!membership) return null;
  const name = membership.keys.name;
  // A kind the patient turned off shows as one plain line, never as an empty list.
  const facts = sharing.records ? Object.entries(sharedFacts) : [];
  const results = sharing.records ? Object.entries(sharedResults) : [];
  const screening = sharing.records ? sharedScreening : null;
  const sharedPulse = sharing.pulse ? pulseDays : [];
  return (
    <section className="card stack stack--sm" aria-labelledby="shared-title">
      <h2 id="shared-title" className="title-lg cluster cluster--sm">
        <Icon name="files" />
        {t('hearth.sharedTitle', { name })}
      </h2>
      {!sharing.records && <p className="muted">{t('hearth.notSharingRecords', { name })}</p>}
      {!sharing.pulse && <p className="muted">{t('hearth.notSharingPulse', { name })}</p>}
      {facts.length === 0 && results.length === 0 && !screening && sharedPulse.length === 0 ? (
        sharing.records && sharing.pulse && <p className="muted">{t('hearth.sharedEmpty')}</p>
      ) : (
        <>
          {screening && (
            <p>
              {t('hearth.sharedScreening', {
                date: formatDate(language, screening.at, { dateStyle: 'medium' }),
                possible: formatNumber(language, screening.possible),
                conversation: formatNumber(language, screening.conversation),
              })}
            </p>
          )}
          {results.length > 0 && (
            <ul className="stack stack--sm" role="list">
              {results.map(([nct, group]) => (
                <li key={nct} className="cluster cluster--sm">
                  <GroupPill group={group as 'POSSIBLE_MATCH' | 'NEEDS_CONVERSATION'} />
                  <span>{programsById.get(nct)?.title ?? nct}</span>
                  <span className="fine-print muted">{nct}</span>
                </li>
              ))}
            </ul>
          )}
          {sharedPulse.length > 0 && <SharedPulse name={name} days={sharedPulse} />}
          {sharing.records && (
            <>
              <p>{t('hearth.sharedFacts', { count: formatNumber(language, facts.length) })}</p>
              <ul className="stack stack--sm" role="list">
                {facts.map(([id, f]) => (
                  <li key={id}>
                    {factLabel(t, id)}:{' '}
                    <strong>
                      <FactValue id={id} value={f} />
                    </strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {sharing.records && (
        <>
          <div className="cluster cluster--sm">
            <Button
              variant="secondary"
              disabled={facts.length === 0}
              onClick={() =>
                onNotice(
                  t('hearth.copyDone', {
                    count: formatNumber(language, actions.copySharedFacts()),
                  }),
                )
              }
            >
              {t('hearth.copyFacts')}
            </Button>
            <Button
              disabled={localChanges === 0}
              onClick={() =>
                void actions.sendLocalChanges().then(() => onNotice(t('hearth.sendDone', { name })))
              }
            >
              {t('hearth.sendChanges', { count: formatNumber(language, localChanges) })}
            </Button>
          </div>
          {localChanges === 0 && (
            <p className="fine-print muted">{t('hearth.sendNone', { name })}</p>
          )}
        </>
      )}
    </section>
  );
}

/** Daily Pulse as the patient shares it: each day's level and its worst symptoms, as words. */
function SharedPulse({
  name,
  days,
}: {
  name: string;
  days: ReturnType<typeof useHearth>['sharedPulse'];
}) {
  const { t, language } = usePreferences();
  const list = new Intl.ListFormat(language, { style: 'long', type: 'conjunction' });
  return (
    <div className="stack stack--sm">
      <h3 className="title-md">{t('hearth.pulseTitle')}</h3>
      <ul className="stack stack--sm" role="list">
        {days.slice(0, 7).map(({ date, day }) => {
          const worst = Object.entries(day.worst).sort((a, b) => b[1] - a[1]);
          return (
            <li key={date} className="stack">
              <strong>
                {t('hearth.pulseDay', {
                  date: formatDate(language, date, { dateStyle: 'medium' }),
                  level: t(`hearth.pulseLevel.${day.level ?? 'NONE'}`),
                })}
              </strong>
              {worst.length > 0 && (
                <span>
                  {t('hearth.pulseWorst', {
                    list: list.format(
                      worst.map(([s, n]) =>
                        t('hearth.pulseSymptom', {
                          symptom: t(`pulse.symptoms.${s}` as MessageKey),
                          level: t(`pulse.scale.severity${n}` as MessageKey),
                        }),
                      ),
                    ),
                  })}
                </span>
              )}
              {day.temperatureC !== undefined && (
                <span>
                  {t('hearth.pulseTemp', { value: formatNumber(language, day.temperatureC) })}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="fine-print muted">{t('hearth.pulseNote', { name })}</p>
    </div>
  );
}

function RelayCard() {
  const { t } = usePreferences();
  const { membership, actions } = useHearth();
  const { device } = usePatient();
  if (!membership) return null;
  const s = membership.settings;
  const canHost = device.availability === 'available' && !s.simulateNoModel;
  return (
    <section className="card stack stack--sm" aria-labelledby="relay-title">
      <h2 id="relay-title" className="title-lg cluster cluster--sm">
        <Icon name="sparkles" />
        {t('hearth.relayTitle')}
      </h2>
      <label className="check">
        <input
          type="checkbox"
          checked={s.familyRelay}
          onChange={(e) => void actions.setSettings({ familyRelay: e.target.checked })}
        />
        <span>{t('hearth.familyToggle')}</span>
      </label>
      <p className="fine-print muted">{t('hearth.familyToggleBody')}</p>
      {/* A viewer gets alerts only: it never hosts. */}
      {membership.keys.role === 'viewer' ? null : canHost ? (
        <>
          <label className="check">
            <input
              type="checkbox"
              checked={s.host}
              onChange={(e) => void actions.setSettings({ host: e.target.checked })}
            />
            <span>{t('hearth.hostToggle')}</span>
          </label>
          <p className="fine-print muted">{t('hearth.hostToggleBody')}</p>
          {s.host && (
            <label className="check">
              <input
                type="checkbox"
                checked={s.autoServe}
                onChange={(e) => void actions.setSettings({ autoServe: e.target.checked })}
              />
              <span>{t('hearth.autoServe')}</span>
            </label>
          )}
        </>
      ) : (
        <p className="fine-print muted">{t('hearth.hostNoModel')}</p>
      )}
    </section>
  );
}

function RelayLog() {
  const { t, language } = usePreferences();
  const { membership } = useHearth();
  if (!membership) return null;
  const log = [...membership.relayLog].reverse().slice(0, 10);
  return (
    <section className="card stack stack--sm" aria-labelledby="log-title">
      <h2 id="log-title" className="title-lg cluster cluster--sm">
        <Icon name="history" />
        {t('hearth.logTitle')}
      </h2>
      {log.length === 0 ? (
        <p className="muted">{t('hearth.logEmpty')}</p>
      ) : (
        <ul className="stack stack--sm" role="list">
          {log.map((e) => (
            <li key={`${e.at}-${e.dir}`} className="stack">
              <span>
                {t(
                  e.dir === 'SENT'
                    ? 'hearth.logSent'
                    : e.dir === 'SERVED'
                      ? 'hearth.logServed'
                      : 'hearth.logDeclined',
                  {
                    peer: e.peer,
                    count: formatNumber(language, e.questions),
                    outcome: t(`hearth.outcome.${e.outcome}`),
                  },
                )}
              </span>
              <span className="fine-print muted">
                {when(language, e.at)} · {t('hearth.zeroCloud')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
