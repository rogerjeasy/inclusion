// Daily Pulse → Hearth: when the patient saves a check-in that triages RED, the family circle gets
// one quiet alert ("{name} may need a call"). No symptom, value or word goes into the alert; the
// circle carries only the message key. It fires once per new check-in saved while the app is open,
// never for a check-in that was already there when the page loaded (so a reload doesn't re-alert).
import { useEffect, useRef } from 'react';
import { usePulse } from '../pulse/PulseProvider';
import { useCircleAlerts, useHearthOptional } from './HearthProvider';
import { pulseDays } from './pulseShare';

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

/**
 * Daily Pulse → Hearth: the patient's own device shares the last days' check-ins with the circle
 * (the level shown and the worst rating of each symptom; never the patient's words), so a
 * caregiver sees how the days went. Only what changed is published; old days are withdrawn.
 */
export function PulseShareBridge(): null {
  const { checkins, today, ready } = usePulse();
  const hearth = useHearthOptional();
  const owner = hearth?.membership?.keys.role === 'owner';
  // Off: nothing is shared (the provider withdraws what was); back on: every day is shared again.
  const on = hearth?.membership?.settings.sharePulse !== false;
  const circle = hearth?.membership?.keys.circle;
  const share = hearth?.actions.sharePulse;
  const days = JSON.stringify(ready && owner && on ? pulseDays(checkins, today) : null);
  useEffect(() => {
    if (!share || days === 'null') return;
    const timer = setTimeout(() => void share(JSON.parse(days)).catch(() => undefined), 1_500);
    return () => clearTimeout(timer);
  }, [days, share, circle]);
  return null;
}
