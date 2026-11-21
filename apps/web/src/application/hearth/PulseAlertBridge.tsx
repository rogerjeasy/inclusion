// Daily Pulse → Hearth: when the patient saves a check-in that triages RED, the family circle gets
// one quiet alert ("{name} may need a call"). No symptom, value or word goes into the alert; the
// circle carries only the message key. It fires once per new check-in saved while the app is open,
// never for a check-in that was already there when the page loaded (so a reload doesn't re-alert).
import { useEffect, useRef } from 'react';
import { usePulse } from '../pulse/PulseProvider';
import { useCircleAlerts } from './HearthProvider';

export function PulseAlertBridge(): null {
  const { todayCheckIn, ready } = usePulse();
  const { publishCircleAlert } = useCircleAlerts();
  const seen = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!ready) return;
    const at = todayCheckIn?.at ?? null;
    if (seen.current === undefined) {
      seen.current = at;
      return;
    }
    if (at === null || at === seen.current) return;
    seen.current = at;
    if (todayCheckIn?.triage?.level === 'RED') {
      void publishCircleAlert('RED_FLAG', 'hearth.alertMsg.redFlag');
    }
  }, [ready, todayCheckIn, publishCircleAlert]);

  return null;
}
