// The direct link's pure rules against the shared vectors (packages/conformance/hearth/direct.json),
// which Android runs too and iOS will.
import { loadHearth } from '@inclusion/conformance';
import {
  chooseRoute,
  directRole,
  encodeDirectFrame,
  fromBase64Url,
  isDirectSignal,
  parseDirectFrame,
  parseDirectSignal,
  PUBLIC_STUN_URLS,
  DIRECT_SIGNAL_TTL_MS,
  sdpFingerprint,
  signalFresh,
  toBase64Url,
  type RouteInput,
} from '..';

interface Vectors {
  stunUrls: string[];
  signalTtlMs: number;
  fingerprints: { name: string; sdp: string; expect: string | null }[];
  signals: { name: string; input: unknown; ok: boolean }[];
  isSignal: [unknown, boolean][];
  roles: [string, string, string][];
  now: string;
  fresh: [string, boolean][];
  routes: { input: RouteInput; expect: string }[];
  frames: { name: string; input: unknown; ok: boolean }[];
  base64url: [number[], string][];
  base64urlInvalid: string[];
}

const v = loadHearth('direct') as Vectors;

describe('Hearth direct link (conformance)', () => {
  it('uses public STUN only, and the shared signal lifetime', () => {
    expect(PUBLIC_STUN_URLS).toEqual(v.stunUrls);
    expect(DIRECT_SIGNAL_TTL_MS).toBe(v.signalTtlMs);
    expect(PUBLIC_STUN_URLS.some((u) => u.startsWith('turn'))).toBe(false);
  });

  it.each(v.fingerprints)('fingerprint: $name', ({ sdp, expect: want }) => {
    expect(sdpFingerprint(sdp)).toBe(want);
  });

  it.each(v.signals)('signal: $name', ({ input, ok }) => {
    expect(parseDirectSignal(input) !== null).toBe(ok);
  });

  it('recognizes signals by their type only', () => {
    for (const [raw, want] of v.isSignal) expect(isDirectSignal(raw)).toBe(want);
  });

  it('lets the smaller device id offer', () => {
    for (const [self, peer, want] of v.roles) expect(directRole(self, peer)).toBe(want);
  });

  it('uses a signal only while it is fresh', () => {
    const now = Date.parse(v.now);
    for (const [at, want] of v.fresh) expect(signalFresh(at, now)).toBe(want);
  });

  it('goes direct only when every check holds', () => {
    for (const r of v.routes) expect(chooseRoute(r.input)).toBe(r.expect);
  });

  it.each(v.frames)('frame: $name', ({ input, ok }) => {
    const f = parseDirectFrame(input);
    expect(f !== null).toBe(ok);
    if (f) expect(parseDirectFrame(JSON.parse(encodeDirectFrame(f)))).toEqual(f);
  });

  it('encodes base64url canonically', () => {
    for (const [bytes, text] of v.base64url) {
      expect(toBase64Url(new Uint8Array(bytes))).toBe(text);
      expect([...(fromBase64Url(text) ?? [])]).toEqual(bytes);
    }
    for (const bad of v.base64urlInvalid) expect(fromBase64Url(bad)).toBeNull();
  });
});
