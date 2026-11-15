import { usePatient, useT } from '../../../application';
import { Icon } from '../Icon';

/** PRV-08: always visible. Says where trial questions are answered right now. */
export function CapabilityBadge() {
  const t = useT();
  const { device, state } = usePatient();
  const onDevice = device.availability === 'available';
  const kind = onDevice ? 'device' : state.privacy === 'CLOUD_BACKUP' ? 'cloud' : 'rules';
  return (
    <span className={`capability capability--${kind}`} title={t(`capability.${kind}Hint`)}>
      <Icon name={kind === 'device' ? 'device' : kind === 'cloud' ? 'cloud' : 'checklist'} />
      <span>{t(`capability.${kind}`)}</span>
    </span>
  );
}
