// Daily Pulse → Hearth: one quiet circle alert for a newly saved RED check-in, none otherwise.
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PulseAlertBridge } from './PulseAlertBridge';

type CheckInLike = { at: string; triage?: { level: 'RED' | 'AMBER' | 'GREEN' } } | undefined;
const pulse = { ready: true, todayCheckIn: undefined as CheckInLike };
const publishCircleAlert = vi.fn(async () => true);

vi.mock('../pulse/PulseProvider', () => ({ usePulse: () => pulse }));
vi.mock('./HearthProvider', () => ({ useCircleAlerts: () => ({ publishCircleAlert }) }));

beforeEach(() => {
  publishCircleAlert.mockClear();
  pulse.todayCheckIn = undefined;
});

describe('PulseAlertBridge', () => {
  it('alerts the circle once when a RED check-in is saved', () => {
    const view = render(<PulseAlertBridge />);
    pulse.todayCheckIn = { at: '2026-11-21T08:00:00Z', triage: { level: 'RED' } };
    view.rerender(<PulseAlertBridge />);
    view.rerender(<PulseAlertBridge />);
    expect(publishCircleAlert).toHaveBeenCalledTimes(1);
    expect(publishCircleAlert).toHaveBeenCalledWith('RED_FLAG', 'hearth.alertMsg.redFlag');
  });

  it('does not re-alert for a RED check-in that was already there on load', () => {
    pulse.todayCheckIn = { at: '2026-11-21T08:00:00Z', triage: { level: 'RED' } };
    const view = render(<PulseAlertBridge />);
    view.rerender(<PulseAlertBridge />);
    expect(publishCircleAlert).not.toHaveBeenCalled();
  });

  it('stays quiet for amber and green check-ins', () => {
    const view = render(<PulseAlertBridge />);
    pulse.todayCheckIn = { at: '2026-11-21T08:00:00Z', triage: { level: 'AMBER' } };
    view.rerender(<PulseAlertBridge />);
    pulse.todayCheckIn = { at: '2026-11-21T09:00:00Z', triage: { level: 'GREEN' } };
    view.rerender(<PulseAlertBridge />);
    expect(publishCircleAlert).not.toHaveBeenCalled();
  });
});
