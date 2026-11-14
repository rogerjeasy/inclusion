import { describe, expect, it, vi } from 'vitest';

const initializeApp = vi.fn(() => ({ name: '[DEFAULT]' }));
vi.mock('firebase-admin/app', () => ({ getApps: () => [], initializeApp }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: vi.fn() }));

const { adminApp } = await import('../src/admin.js');

describe('adminApp', () => {
  it('initializes the default app when only firebase-functions’ named app exists', () => {
    const app = adminApp([{ name: '__FIREBASE_FUNCTIONS_SDK__' } as never]);
    expect(initializeApp).toHaveBeenCalledTimes(1);
    expect(app.name).toBe('[DEFAULT]');
  });

  it('reuses an existing default app', () => {
    initializeApp.mockClear();
    const existing = { name: '[DEFAULT]' } as never;
    expect(adminApp([existing])).toBe(existing);
    expect(initializeApp).not.toHaveBeenCalled();
  });
});
