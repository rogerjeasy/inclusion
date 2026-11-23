// The Hearth direct link on the browser's RTCPeerConnection (DirectLinkPort). One negotiated data
// channel per link; ICE candidates are gathered before the SDP is handed over, so they travel inside
// the signed signal. Public STUN only (address discovery), never a TURN relay. Every frame is an
// EncryptedPayload through the egress module, on the privacy ledger before it is sent, and the STUN
// lookup is on the ledger too.
import type { DirectLinkPort, LedgerPort, PeerHandlers, PeerLink } from '../../application';
import { DIRECT_HOST, normalizeFingerprint, PUBLIC_STUN_URLS, STUN_HOST } from '../../domain';
import type { Egress } from '../egress';

/** How long to wait for ICE gathering before handing over what was found. */
export const GATHER_TIMEOUT_MS = 5_000;

type Rtc = typeof RTCPeerConnection;

function gathered(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener('icegatheringstatechange', check);
  });
}

/** The remote certificate's fingerprint from the transport stats (null when not reported). */
export async function remoteCertFingerprint(pc: RTCPeerConnection): Promise<string | null> {
  const stats = await pc.getStats();
  let found: string | null = null;
  stats.forEach((r: { type?: string; remoteCertificateId?: string }) => {
    if (found || r.type !== 'transport' || !r.remoteCertificateId) return;
    const cert = stats.get(r.remoteCertificateId) as
      { fingerprint?: string; fingerprintAlgorithm?: string } | undefined;
    if (cert?.fingerprint && cert.fingerprintAlgorithm)
      found = normalizeFingerprint(cert.fingerprintAlgorithm, cert.fingerprint);
  });
  return found;
}

export function createWebRtcLinks(
  egress: Egress,
  ledger: LedgerPort,
  rtc: Rtc | undefined = typeof RTCPeerConnection === 'function' ? RTCPeerConnection : undefined,
  gatherMs = GATHER_TIMEOUT_MS,
): DirectLinkPort {
  return {
    available: rtc !== undefined,
    open(handlers: PeerHandlers, options): PeerLink {
      if (!rtc) throw new Error('webrtc-unavailable');
      const pc = new rtc({
        iceServers: options.stun ? [{ urls: [...PUBLIC_STUN_URLS] }] : [],
      });
      // Negotiated on both sides (same id), so the offer carries the data section from the start.
      const channel = pc.createDataChannel('hearth', { negotiated: true, id: 0, ordered: true });
      let closed = false;
      const closeOnce = () => {
        if (closed) return;
        closed = true;
        handlers.onClose();
      };
      channel.onopen = () => handlers.onOpen();
      channel.onclose = closeOnce;
      channel.onmessage = (e: MessageEvent) => {
        if (typeof e.data !== 'string') return;
        void ledger.append({
          host: DIRECT_HOST,
          purpose: 'HEARTH_DIRECT',
          bytesOut: 0,
          bytesIn: e.data.length,
          dataClass: 'ENCRYPTED',
          carriesPatientData: false,
        });
        handlers.onMessage(e.data);
      };
      pc.addEventListener('connectionstatechange', () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') closeOnce();
      });

      // Gathering starts with setLocalDescription: the STUN lookup is recorded first.
      const setLocal = async (desc: RTCSessionDescriptionInit): Promise<string> => {
        const apply = async () => {
          await pc.setLocalDescription(desc);
          await gathered(pc, gatherMs);
          return pc.localDescription?.sdp ?? '';
        };
        return options.stun
          ? egress.send(
              {
                host: STUN_HOST,
                purpose: 'HEARTH_DIRECT',
                bytesOut: 0,
                bytesIn: 0,
                dataClass: 'NONE',
                carriesPatientData: false,
              },
              apply,
            )
          : apply();
      };

      return {
        async createOffer() {
          return setLocal(await pc.createOffer());
        },
        async createAnswer(offerSdp) {
          await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
          return setLocal(await pc.createAnswer());
        },
        async acceptAnswer(answerSdp) {
          await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
        },
        remoteFingerprint: () => remoteCertFingerprint(pc).catch(() => null),
        async send(frame) {
          if (channel.readyState !== 'open') return false;
          await egress.sendEncrypted(
            {
              kind: 'CIRCLE',
              host: DIRECT_HOST,
              purpose: frame.purpose,
              ct: frame.sealed.ct,
              iv: frame.sealed.iv,
              carriesPatientData: frame.carriesPatientData,
              ...(frame.rung !== undefined && { rung: frame.rung }),
            },
            async () => channel.send(frame.text),
          );
          return true;
        },
        close() {
          closed = true;
          channel.close();
          pc.close();
        },
      };
    },
  };
}
