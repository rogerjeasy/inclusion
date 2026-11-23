// The browser adapter of the direct link against a stand-in RTCPeerConnection: public STUN only,
// the STUN lookup and every frame on the ledger first, and the certificate read from the stats.
import { describe, expect, it } from 'vitest';
import { DIRECT_HOST, STUN_HOST, type Sealed } from '../../domain';
import { createEgress } from '../egress';
import { createLedger } from '../ledger';
import { createWebRtcLinks, remoteCertFingerprint } from './webrtc';

class FakeChannel {
  readyState = 'connecting';
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  send(t: string) {
    this.sent.push(t);
  }
  close() {
    this.readyState = 'closed';
  }
}

const HEX = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');

class FakePc {
  static last: FakePc | null = null;
  readonly channel = new FakeChannel();
  iceGatheringState = 'new';
  connectionState = 'new';
  localDescription: { sdp: string } | null = null;
  remote: { type: string; sdp: string } | null = null;
  constructor(readonly config: RTCConfiguration) {
    FakePc.last = this;
  }
  createDataChannel() {
    return this.channel;
  }
  addEventListener() {}
  removeEventListener() {}
  async createOffer() {
    return { type: 'offer', sdp: 'offer-sdp' };
  }
  async createAnswer() {
    return { type: 'answer', sdp: 'answer-sdp' };
  }
  async setLocalDescription(d: { sdp: string }) {
    this.localDescription = { sdp: `${d.sdp}+candidates` };
    this.iceGatheringState = 'complete';
  }
  async setRemoteDescription(d: { type: string; sdp: string }) {
    this.remote = d;
  }
  async getStats() {
    return new Map<string, unknown>([
      ['T1', { type: 'transport', remoteCertificateId: 'C2' }],
      ['C1', { type: 'certificate', fingerprint: 'ff', fingerprintAlgorithm: 'sha-256' }],
      ['C2', { type: 'certificate', fingerprint: HEX, fingerprintAlgorithm: 'SHA-256' }],
    ]);
  }
  close() {
    this.connectionState = 'closed';
  }
}

const rtc = FakePc as unknown as typeof RTCPeerConnection;

describe('WebRTC direct links', () => {
  it('uses public STUN only and records the lookup before gathering', async () => {
    const ledger = createLedger();
    const links = createWebRtcLinks(createEgress(ledger), ledger, rtc, 10);
    expect(links.available).toBe(true);
    const link = links.open(
      { onOpen: () => undefined, onClose: () => undefined, onMessage: () => undefined },
      { stun: true },
    );
    const servers = FakePc.last?.config.iceServers ?? [];
    expect(servers.flatMap((s) => s.urls)).toEqual(['stun:stun.l.google.com:19302']);
    expect(JSON.stringify(servers)).not.toMatch(/turn/i);
    expect(await link.createOffer()).toBe('offer-sdp+candidates');
    expect(await ledger.list()).toMatchObject([
      { host: STUN_HOST, purpose: 'HEARTH_DIRECT', dataClass: 'NONE', carriesPatientData: false },
    ]);
  });

  it('asks no STUN server for a local-only link (the demo)', async () => {
    const ledger = createLedger();
    const links = createWebRtcLinks(createEgress(ledger), ledger, rtc, 10);
    const link = links.open(
      { onOpen: () => undefined, onClose: () => undefined, onMessage: () => undefined },
      { stun: false },
    );
    expect(FakePc.last?.config.iceServers).toEqual([]);
    expect(await link.createAnswer('offer')).toBe('answer-sdp+candidates');
    expect(FakePc.last?.remote).toEqual({ type: 'offer', sdp: 'offer' });
    expect(await ledger.list()).toEqual([]);
  });

  it('records each frame as ciphertext before sending, and only on an open channel', async () => {
    const ledger = createLedger();
    const links = createWebRtcLinks(createEgress(ledger), ledger, rtc, 10);
    const received: string[] = [];
    const link = links.open(
      { onOpen: () => undefined, onClose: () => undefined, onMessage: (t) => received.push(t) },
      { stun: false },
    );
    const pc = FakePc.last as FakePc;
    const frame = {
      text: '{"t":"frame"}',
      sealed: { ct: new Uint8Array(40) as Sealed<Uint8Array>, iv: new Uint8Array(12) },
      purpose: 'HEARTH_RELAY_REQUEST' as const,
      carriesPatientData: true,
      rung: 'FAMILY_DEVICE' as const,
    };
    expect(await link.send(frame)).toBe(false);
    pc.channel.readyState = 'open';
    expect(await link.send(frame)).toBe(true);
    expect(pc.channel.sent).toEqual(['{"t":"frame"}']);
    expect(await ledger.list()).toMatchObject([
      {
        host: DIRECT_HOST,
        purpose: 'HEARTH_RELAY_REQUEST',
        bytesOut: 52,
        dataClass: 'ENCRYPTED',
        rung: 'FAMILY_DEVICE',
      },
    ]);
    pc.channel.onmessage?.({ data: 'hello' });
    pc.channel.onmessage?.({ data: new ArrayBuffer(2) });
    expect(received).toEqual(['hello']);
  });

  it('reads the remote certificate fingerprint from the transport stats', async () => {
    const pc = new FakePc({});
    expect(await remoteCertFingerprint(pc as unknown as RTCPeerConnection)).toBe(
      `sha-256 ${HEX.toUpperCase()}`,
    );
  });

  it('is unavailable without RTCPeerConnection', () => {
    const ledger = createLedger();
    expect(createWebRtcLinks(createEgress(ledger), ledger, undefined).available).toBe(false);
  });
});
