// Browser notifications for Eligibility Calendar reminders (MAT-07). Local only: nothing is sent
// anywhere, and the text is the quiet copy the app passes in (no medical detail, PRV-11).
import type { NotificationState, NotifierPort } from '../../application';

type NotificationCtor = {
  readonly permission: NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  new (title: string, options?: NotificationOptions): Notification;
};

const api = (): NotificationCtor | undefined =>
  typeof window !== 'undefined' && 'Notification' in window
    ? (window.Notification as unknown as NotificationCtor)
    : undefined;

export function createNotifier(): NotifierPort {
  return {
    permission(): NotificationState {
      return api()?.permission ?? 'unsupported';
    },
    async request(): Promise<NotificationState> {
      const n = api();
      if (!n) return 'unsupported';
      try {
        return await n.requestPermission();
      } catch {
        return n.permission;
      }
    },
    show(title, body, options = {}) {
      const n = api();
      if (!n || n.permission !== 'granted') return false;
      try {
        // One tag per feature: a newer reminder replaces an older one instead of stacking.
        const note = new n(title, {
          body,
          tag: options.tag ?? 'inclusion-reminder',
          icon: '/icon-192.png',
        });
        const { onClick } = options;
        if (onClick)
          note.onclick = () => {
            window.focus();
            note.close();
            onClick();
          };
        return true;
      } catch {
        return false; // e.g. Android Chrome requires a service worker notification
      }
    },
  };
}
