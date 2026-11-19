import { describe, expect, it } from 'vitest';
import { bundlePing } from '../src/bundle/build.js';

describe('bundle ping', () => {
  it('carries only the version and wakes iOS silently', () => {
    const m = bundlePing(7);
    expect(m.topic).toBe('bundle-oncology-us');
    expect(m.data).toEqual({ v: '7' });
    expect(m.apns?.payload?.aps).toEqual({ contentAvailable: true });
    expect(m.apns?.headers).toEqual({ 'apns-push-type': 'background', 'apns-priority': '5' });
    expect(m).not.toHaveProperty('notification');
    expect(m.apns?.payload?.aps).not.toHaveProperty('alert');
  });
});
