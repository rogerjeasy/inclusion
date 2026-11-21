import { useHearthOptional, usePatient, useT } from '../../../application';
import { Icon } from '../Icon';

/** PRV-08: always visible. Says where trial questions are answered right now. */
export function CapabilityBadge() {
  const t = useT();
  const { device, state } = usePatient();
  const hearth = useHearthOptional();
  // Hearth (PRV-14): no model here, but a trusted family device lends its own.
  if (hearth?.usingFamily && hearth.host) {
    const name = hearth.host.name;
    return (
      <span className="capability capability--family" title={t('hearth.badgeHint', { name })}>
        <Icon name="heart" />
        <span>{t('hearth.badge', { name })}</span>
      </span>
    );
  }
  const onDevice = device.availability === 'available';
  const kind = onDevice ? 'device' : state.privacy === 'CLOUD_BACKUP' ? 'cloud' : 'rules';
  return (
    <span className={`capability capability--${kind}`} title={t(`capability.${kind}Hint`)}>
      <Icon name={kind === 'device' ? 'device' : kind === 'cloud' ? 'cloud' : 'checklist'} />
      <span>{t(`capability.${kind}`)}</span>
    </span>
  );
}
