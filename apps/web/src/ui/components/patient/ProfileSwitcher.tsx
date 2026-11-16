// Whose workspace is open (REC-14). Shown only once a caregiver has added someone.
import { Link } from 'react-router-dom';
import { usePatient, usePreferences } from '../../../application';
import { PATHS } from '../../routing/paths';
import { SelectField } from '../SelectField';

const SELF = '__self__';

export function ProfileSwitcher() {
  const { t } = usePreferences();
  const { profiles, actions } = usePatient();
  if (profiles.list.length === 0) return null;
  return (
    <div className="profile-switcher cluster cluster--sm">
      <SelectField
        label={t('profiles.label')}
        value={profiles.active ?? SELF}
        options={[
          { value: SELF, label: t('profiles.self') },
          ...profiles.list.map((p) => ({ value: p.id, label: p.label })),
        ]}
        onChange={(v) => void actions.switchProfile(v === SELF ? null : v)}
      />
      <Link to={PATHS.profiles}>{t('profiles.manage')}</Link>
    </div>
  );
}
