// Ports the Hearth circle needs from infrastructure. The application decides what to share, with
// whom and when; infra does the cryptography (Web Crypto) and moves ciphertext (Firestore).
import type { CircleBox, JudgeRung, Sealed } from '../../domain';
import type { LedgerPurpose } from '../patient/ports';

/** One AES-GCM ciphertext and its IV, made on this device. The only thing a mailbox carries. */
export interface SealedBox {
  readonly ct: Sealed<Uint8Array>;
  readonly iv: Uint8Array;
}

export interface DeviceKey {
  /** Uncompressed P-256 point, base64url (87 characters). */
  readonly pub: string;
  /** The private key as a JWK, kept only in this workspace's encrypted vault. */
  readonly priv: JsonWebKey;
}

export interface HearthCryptoPort {
  /** A new ECDH P-256 key pair for this device in one circle. */
  newDeviceKey(): Promise<DeviceKey>;
  /** Opaque 11-character id of a public key (the mailbox's recipient id `rk`). */
  keyId(pub: string): Promise<string>;
  /** 32 random bytes, base64url: a circle key. */
  newSecret(): string;
  /** 128 random bits, base64url: a circle, mailbox or message id. */
  randomId(): string;
  /** A fresh 16-character pairing code (80 random bits). */
  newPairCode(): string;
  /** The pairing mailbox id and key derived from a code. */
  pairKeys(code: string): Promise<{ readonly pairId: string; readonly key: string }>;
  /** The six-digit short authentication string both screens show. */
  sas(pairId: string, ownerPub: string, joinerPub: string): Promise<string>;
  /** The opaque id of a member's document of one kind (HMAC under the alert key). */
  docId(alertKey: string, label: string): Promise<string>;
  /** AES-256-GCM with a shared key; `aad` binds the ciphertext to its mailbox slot. */
  seal(key: string, aad: string, value: unknown): Promise<SealedBox>;
  open(key: string, aad: string, box: SealedBox): Promise<unknown>;
  /** Seals to one recipient's public key (ephemeral ECDH + HKDF + AES-GCM). */
  sealTo(pub: string, aad: string, value: unknown): Promise<SealedBox>;
  openWith(priv: JsonWebKey, aad: string, box: SealedBox): Promise<unknown>;
}

/** One mailbox document as stored: ciphertext only, plus the envelope. */
export interface MailItem {
  readonly id: string;
  readonly box: SealedBox;
  /** Key epoch (shared documents) or format version (sealed boxes). */
  readonly v: number;
  /** Opaque recipient key id, for boxes sealed to one device. */
  readonly rk?: string;
  /** Server time of the last write (ms), for "last seen". */
  readonly updatedAt: number | null;
}

export interface PutOptions {
  readonly v: number;
  readonly rk?: string;
  /** The ledger purpose, when the box alone does not say (a relay answer vs a request). */
  readonly purpose?: Extract<LedgerPurpose, `HEARTH_${string}`>;
  /** The ladder rung, for a relay message. */
  readonly rung?: JudgeRung;
}

export interface CircleMailboxPort {
  /** Writes ciphertext; the egress module records it on the privacy ledger first. */
  put(
    circle: string,
    box: CircleBox,
    id: string,
    sealed: SealedBox,
    options: PutOptions,
  ): Promise<void>;
  get(circle: string, box: CircleBox, id: string): Promise<MailItem | null>;
  remove(circle: string, box: CircleBox, id: string): Promise<void>;
  /** Calls back with the box's current documents (only those for `rk` when given) on each change. */
  watch(
    circle: string,
    box: CircleBox,
    rk: string | null,
    onItems: (items: readonly MailItem[]) => void,
  ): () => void;
  /** Host name for the ledger. */
  readonly host: string;
}
