import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNotifier } from './index';

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static last: FakeNotification | null = null;
  static requestPermission = async (): Promise<NotificationPermission> => 'granted';
  onclick: (() => void) | null = null;
  close = vi.fn();
  constructor(
    readonly title: string,
    readonly options: NotificationOptions,
  ) {
    FakeNotification.last = this;
  }
}

describe('notifier', () => {
  const original = (window as { Notification?: unknown }).Notification;
  afterEach(() => {
    (window as { Notification?: unknown }).Notification = original;
    FakeNotification.permission = 'granted';
    FakeNotification.last = null;
  });

  it('shows the quiet text under the reminder tag by default, with nothing on a tap', () => {
    (window as { Notification?: unknown }).Notification = FakeNotification;
    expect(createNotifier().show('Inclusion', 'Time for your check-in.')).toBe(true);
    expect(FakeNotification.last?.options).toMatchObject({
      body: 'Time for your check-in.',
      tag: 'inclusion-reminder',
    });
    expect(FakeNotification.last?.onclick).toBeNull();
  });

  it('a tap brings the app to the front, closes the notice and runs the handler', () => {
    (window as { Notification?: unknown }).Notification = FakeNotification;
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    const onClick = vi.fn();
    createNotifier().show('Inclusion', 'Rosa may need a call.', {
      tag: 'inclusion-hearth',
      onClick,
    });
    const note = FakeNotification.last;
    expect(note?.options.tag).toBe('inclusion-hearth');
    note?.onclick?.();
    expect(focus).toHaveBeenCalled();
    expect(note?.close).toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
    focus.mockRestore();
  });

  it('shows nothing without permission', () => {
    FakeNotification.permission = 'denied';
    (window as { Notification?: unknown }).Notification = FakeNotification;
    expect(createNotifier().show('Inclusion', 'x', { onClick: vi.fn() })).toBe(false);
    expect(FakeNotification.last).toBeNull();
  });
});
