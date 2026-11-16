// Caregiver profiles (REC-14): add, open, rename and remove the people this device screens for.
import { useState, type FormEvent } from 'react';
import { MAX_PROFILES, usePatient, usePreferences, type Profile } from '../../application';
import { Alert, Button, Icon, TextField } from '../components';
import { PageHeader } from '../components/patient/bits';
import { PatientShell } from '../components/patient/PatientShell';
import { formatNumber } from '../lib/format';

function ProfileRow({ p }: { p: Profile }) {
  const { t } = usePreferences();
  const { profiles, actions } = usePatient();
  const [mode, setMode] = useState<'view' | 'rename' | 'remove'>('view');
  const [name, setName] = useState(p.label);
  const open = profiles.active === p.id;
  const rename = (e: FormEvent) => {
    e.preventDefault();
    void actions.renameProfile(p.id, name).then(() => setMode('view'));
  };
  return (
    <li className="card stack stack--sm">
      <div className="cluster cluster--between">
        <strong className="cluster cluster--sm">
          <Icon name="heart" />
          {p.label}
        </strong>
        {open ? (
          <span className="chip">
            <Icon name="check" />
            {t('profiles.current')}
          </span>
        ) : (
          <Button variant="secondary" onClick={() => void actions.switchProfile(p.id)}>
            {t('profiles.open')}
          </Button>
        )}
      </div>
      {mode === 'view' && (
        <div className="cluster cluster--sm">
          <Button variant="ghost" onClick={() => setMode('rename')}>
            {t('profiles.rename')}
          </Button>
          <Button variant="ghost" className="btn--danger" onClick={() => setMode('remove')}>
            {t('profiles.remove')}
          </Button>
        </div>
      )}
      {mode === 'rename' && (
        <form className="stack stack--sm" onSubmit={rename}>
          <TextField
            label={t('profiles.renameLabel', { name: p.label })}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
          <div className="cluster cluster--sm">
            <Button type="submit">{t('profiles.save')}</Button>
            <Button variant="ghost" onClick={() => setMode('view')}>
              {t('profiles.cancel')}
            </Button>
          </div>
        </form>
      )}
      {mode === 'remove' && (
        <div className="confirm-box stack stack--sm" role="alert">
          <p>{t('profiles.removeConfirm', { name: p.label })}</p>
          <div className="cluster cluster--sm">
            <Button
              className="btn--danger"
              variant="secondary"
              onClick={() => void actions.removeProfile(p.id)}
            >
              {t('profiles.removeYes')}
            </Button>
            <Button variant="ghost" onClick={() => setMode('view')}>
              {t('profiles.cancel')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function ProfilesPage() {
  const { t } = usePreferences();
  return (
    <PatientShell>
      <PageHeader
        eyebrow={t('profiles.eyebrow')}
        title={t('profiles.title')}
        lede={t('profiles.lede')}
      />
      <Profiles />
      <p className="fine-print muted cluster cluster--sm">
        <Icon name="shield" />
        {t('profiles.wipeNote')}
      </p>
    </PatientShell>
  );
}

function Profiles() {
  const { t, language } = usePreferences();
  const { profiles, actions } = usePatient();
  const [label, setLabel] = useState('');
  const [failed, setFailed] = useState(false);
  const full = profiles.list.length >= MAX_PROFILES;
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await actions.addProfile(label);
    setFailed(!ok);
    if (ok) setLabel('');
  };
  return (
    <>
      <ul className="stack stack--sm">
        <li className="card stack stack--sm">
          <div className="cluster cluster--between">
            <strong className="cluster cluster--sm">
              <Icon name="people" />
              {t('profiles.selfName')}
            </strong>
            {profiles.active === null ? (
              <span className="chip">
                <Icon name="check" />
                {t('profiles.current')}
              </span>
            ) : (
              <Button variant="secondary" onClick={() => void actions.switchProfile(null)}>
                {t('profiles.open')}
              </Button>
            )}
          </div>
        </li>
        {profiles.list.map((p) => (
          <ProfileRow key={p.id} p={p} />
        ))}
      </ul>
      <section className="card stack stack--sm" aria-labelledby="add-title">
        <h2 id="add-title" className="title-lg">
          {t('profiles.addTitle')}
        </h2>
        {full ? (
          <Alert>{t('profiles.full', { max: formatNumber(language, MAX_PROFILES) })}</Alert>
        ) : (
          <form className="stack stack--sm" onSubmit={add}>
            <TextField
              label={t('profiles.addLabel')}
              value={label}
              maxLength={40}
              onChange={(e) => {
                setLabel(e.target.value);
                setFailed(false);
              }}
            />
            <p className="fine-print muted">{t('profiles.addHint')}</p>
            {failed && (
              <Alert tone="error">
                {t('profiles.full', { max: formatNumber(language, MAX_PROFILES) })}
              </Alert>
            )}
            <div>
              <Button type="submit" disabled={label.trim() === ''}>
                {t('profiles.add')}
              </Button>
            </div>
          </form>
        )}
      </section>
    </>
  );
}
