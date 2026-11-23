// A fake WebRTC network for Hearth direct-link tests: links in one process pair through their SDPs,
// open together, and pass frames (recorded on the ledger as the real adapter does). `tamper` makes
// every link report a certificate other than the signed one; `available: false` is "no WebRTC".
import { DIRECT_HOST } from '../domain';
import type { DirectLinkPort, LedgerPort, PeerHandlers, PeerLink } from '../application';

interface FakeLink extends PeerLink {
  readonly n: number;
  readonly fp: string;
  readonly handlers: PeerHandlers;
  partner: FakeLink | null;
}

export function fakeDirectNetwork(
  ledger: LedgerPort,
  opts: { tamper?: boolean; available?: boolean } = {},
) {
  const links = new Map<number, FakeLink>();
  let count = 0;
  const hex = (n: number) =>
    Array.from({ length: 32 }, (_, i) => ((n * 7 + i) % 256).toString(16).padStart(2, '0'))
      .join(':')
      .toUpperCase();
  const sdpOf = (l: FakeLink) =>
    `v=0\r\na=fingerprint:sha-256 ${l.fp.slice(8)}\r\na=x-link:${l.n}\r\n`;
  const linkOf = (sdp: string) => links.get(Number(/a=x-link:(\d+)/.exec(sdp)?.[1]));
  const opened: number[] = [];
  const port: DirectLinkPort = {
    available: opts.available !== false,
    open(handlers) {
      const n = ++count;
      opened.push(n);
      const link: FakeLink = {
        n,
        fp: `sha-256 ${hex(n)}`,
        handlers,
        partner: null,
        createOffer: async () => sdpOf(link),
        async createAnswer(offer) {
          const other = linkOf(offer);
          if (!other) throw new Error('no offer');
          link.partner = other;
          other.partner = link;
          return sdpOf(link);
        },
        async acceptAnswer() {
          queueMicrotask(() => {
            link.handlers.onOpen();
            link.partner?.handlers.onOpen();
          });
        },
        remoteFingerprint: async () =>
          opts.tamper ? `sha-256 ${hex(999)}` : (link.partner?.fp ?? null),
        async send(frame) {
          if (!link.partner) return false;
          await ledger.append({
            host: DIRECT_HOST,
            purpose: frame.purpose,
            bytesOut: frame.sealed.ct.byteLength + frame.sealed.iv.byteLength,
            bytesIn: 0,
            dataClass: 'ENCRYPTED',
            carriesPatientData: frame.carriesPatientData,
            ...(frame.rung !== undefined && { rung: frame.rung }),
          });
          const to = link.partner;
          queueMicrotask(() => to.handlers.onMessage(frame.text));
          return true;
        },
        close() {
          const p = link.partner;
          link.partner = null;
          if (p && p.partner === link) {
            p.partner = null;
            p.handlers.onClose();
          }
        },
      };
      links.set(n, link);
      return link;
    },
  };
  return { port, opened };
}
