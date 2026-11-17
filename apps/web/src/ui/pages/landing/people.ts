// The four people Inclusion serves, and what it does for each. Shared by the home page and the
// audience page.
import type { MessageKey } from '../../../application';
import type { IconName } from '../../components';

export const PEOPLE: readonly {
  key: 'patient' | 'caregiver' | 'clinician' | 'study';
  icon: IconName;
  title: MessageKey;
  body: MessageKey;
}[] = [
  {
    key: 'patient',
    icon: 'heart',
    title: 'landing.audience.patientTitle',
    body: 'landing.audience.patientBody',
  },
  {
    key: 'caregiver',
    icon: 'people',
    title: 'landing.audience.caregiverTitle',
    body: 'landing.audience.caregiverBody',
  },
  {
    key: 'clinician',
    icon: 'stethoscope',
    title: 'landing.audience.clinicianTitle',
    body: 'landing.audience.clinicianBody',
  },
  {
    key: 'study',
    icon: 'flask',
    title: 'landing.audience.studyTitle',
    body: 'landing.audience.studyBody',
  },
];

export const PERSONA_POINTS: Record<(typeof PEOPLE)[number]['key'], readonly MessageKey[]> = {
  patient: ['audiencePage.patientP1', 'audiencePage.patientP2', 'audiencePage.patientP3'],
  caregiver: ['audiencePage.caregiverP1', 'audiencePage.caregiverP2', 'audiencePage.caregiverP3'],
  clinician: ['audiencePage.clinicianP1', 'audiencePage.clinicianP2', 'audiencePage.clinicianP3'],
  study: ['audiencePage.studyP1', 'audiencePage.studyP2', 'audiencePage.studyP3'],
};
