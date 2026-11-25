// Hearth's pure parts against the shared conformance vectors (packages/conformance/hearth), which
// Android and iOS run too.
import { loadHearth } from '@inclusion/conformance';
import {
  chooseRung,
  docAad,
  docLabel,
  encodeQr,
  formatPairCode,
  inboxAad,
  keysAad,
  mergeLww,
  pairAad,
  pairCodeFromBytes,
  parseAlert,
  parseCircleDoc,
  parsePairAnswer,
  parsePairOffer,
  parsePairWelcome,
  parseRekey,
  parseRelayRequest,
  parseRelayResponse,
  relayAuditLabels,
  parseSigned,
  signingInput,
  lwwValues,
  normalizePairCode,
  sasFromDigest,
  codeFromFragment,
  joinFragment,
  lwwSet,
  selectHost,
  type HostCandidate,
  type LadderInput,
  type LwwMap,
} from '..';

type Json = Record<string, unknown>;

describe('Hearth ladder (conformance)', () => {
  const v = loadHearth('ladder') as { cases: { input: LadderInput; expect: unknown }[] };
  it('has every combination', () => expect(v.cases).toHaveLength(32));
  for (const c of v.cases) {
    it(JSON.stringify(c.input), () => expect(chooseRung(c.input)).toEqual(c.expect));
  }
  it('never picks the cloud without consent', () => {
    for (const c of v.cases)
      if (!c.input.cloudConsent) expect(chooseRung(c.input).rung).not.toBe('CLOUD');
  });
});

describe('Hearth envelope (conformance)', () => {
  const v = loadHearth('envelope') as {
    aad: Record<string, unknown[]>;
    cases: { name: string; parser: string; input: unknown; valid: boolean; fields?: string[] }[];
  };
  const parsers: Record<string, (x: unknown) => unknown> = {
    doc: parseCircleDoc,
    alert: parseAlert,
    offer: parsePairOffer,
    answer: parsePairAnswer,
    welcome: parsePairWelcome,
    rekey: parseRekey,
    request: parseRelayRequest,
    response: parseRelayResponse,
    signed: parseSigned,
  };
  for (const c of v.cases) {
    it(c.name, () => {
      const out = parsers[c.parser]?.(c.input);
      expect(out !== null).toBe(c.valid);
      if (c.fields)
        expect(Object.keys((out as { fields: Json }).fields).sort()).toEqual([...c.fields].sort());
    });
  }
  const audit = (
    v as unknown as { auditLabels: { cases: { name: string; text: string; labels: string[] }[] } }
  ).auditLabels;
  for (const c of audit.cases)
    it(`audit labels: ${c.name}`, () => expect(relayAuditLabels(c.text)).toEqual(c.labels));
  it('binds each ciphertext to its slot', () => {
    const [c, d, e, doc] = v.aad.doc as [string, string, number, string];
    expect(docAad(c, d, e)).toBe(doc);
    const [ic, im, inbox] = v.aad.inbox as string[];
    expect(inboxAad(ic as string, im as string)).toBe(inbox);
    const [kc, kk, keys] = v.aad.keys as string[];
    expect(keysAad(kc as string, kk as string)).toBe(keys);
    const [pp, slot, pair] = v.aad.pair as string[];
    expect(pairAad(pp as string, slot as 'offer')).toBe(pair);
    const [kind, dev, label] = v.aad.docLabel as string[];
    expect(docLabel(kind as 'facts', dev as string)).toBe(label);
  });
});

describe('Hearth host selection (conformance)', () => {
  const v = loadHearth('hosts') as {
    now: string;
    self: string;
    cases: { name: string; candidates: HostCandidate[]; expect: string | null }[];
  };
  for (const c of v.cases) {
    it(c.name, () => expect(selectHost(c.candidates, v.self, Date.parse(v.now))).toBe(c.expect));
  }
});

describe('Hearth signing input (conformance)', () => {
  const v = loadHearth('crypto') as { signingInput: { aad: string; m: string; text: string } };
  it('is the domain tag, the slot and the exact message text', () => {
    expect(signingInput(v.signingInput.aad, v.signingInput.m)).toBe(v.signingInput.text);
  });
});

describe('Hearth LWW (conformance)', () => {
  const v = loadHearth('lww') as {
    cases: { name: string; maps: LwwMap<unknown>[]; expect: Json }[];
  };
  for (const c of v.cases) {
    it(c.name, () => {
      expect(lwwValues(mergeLww(...c.maps))).toEqual(c.expect);
      expect(lwwValues(mergeLww(...[...c.maps].reverse()))).toEqual(c.expect);
    });
  }
  it('keeps the old time when a value is set again unchanged', () => {
    const a = lwwSet({}, 'x', 1, '2026-01-01T00:00:00.000Z', 'AAAAAAAAAAA');
    expect(lwwSet(a, 'x', 1, '2026-02-01T00:00:00.000Z', 'AAAAAAAAAAA')).toBe(a);
  });
});

describe('Hearth pairing (conformance)', () => {
  const v = loadHearth('pairing') as {
    normalize: [string, string][];
    display: [string, string][];
    sasFromDigest: [number[], string][];
  };
  const crypto = loadHearth('crypto') as { pairCode: { bytes: number[]; code: string } };
  it('normalizes typed codes', () => {
    for (const [raw, want] of v.normalize) expect(normalizePairCode(raw) ?? '').toBe(want);
  });
  it('displays codes in groups of four', () => {
    for (const [code, want] of v.display) expect(formatPairCode(code)).toBe(want);
  });
  it('derives the SAS from a digest', () => {
    for (const [bytes, want] of v.sasFromDigest)
      expect(sasFromDigest(new Uint8Array(bytes))).toBe(want);
  });
  it('encodes 80 random bits as 16 characters', () => {
    expect(pairCodeFromBytes(new Uint8Array(crypto.pairCode.bytes))).toBe(crypto.pairCode.code);
  });
  it('carries the code in the fragment only', () => {
    expect(codeFromFragment(joinFragment('K7Q29MXAB3ZD4WTC'))).toBe('K7Q29MXAB3ZD4WTC');
    expect(codeFromFragment('#other=1')).toBeNull();
  });
});

describe('QR encoder', () => {
  it('picks the smallest version and keeps the finder patterns', () => {
    const q = encodeQr('https://inclusion.example/circle/join#code=K7Q29MXAB3ZD4WTC');
    expect(q.size).toBe(q.version * 4 + 17);
    // The top-left finder: a dark 7×7 ring around a light ring around a dark 3×3 centre.
    expect(q.modules[0]?.slice(0, 7)).toEqual([true, true, true, true, true, true, true]);
    expect(q.modules[1]?.slice(0, 7)).toEqual([true, false, false, false, false, false, true]);
    expect(q.modules[3]?.slice(0, 7)).toEqual([true, false, true, true, true, false, true]);
  });
  it('refuses text that does not fit version 10', () => {
    expect(() => encodeQr('x'.repeat(400))).toThrow('qr-too-long');
  });
});
