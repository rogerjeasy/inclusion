// Caregiver profiles (REC-14): several people on one device, such as a parent or a spouse. Each
// profile's facts live in their own vault (its own database and its own non-extractable key), so
// they are encrypted separately. The list of profiles, with the names the caregiver chose, is kept
// encrypted in the account's own vault. The account holder's workspace is the profile with id null.

export interface Profile {
  /** Random, base-36. */
  readonly id: string;
  /** What the caregiver calls them ("Mom"). Stays on the device, encrypted. */
  readonly label: string;
  readonly createdAt: string;
}

export interface ProfilesIndex {
  readonly v: 1;
  /** The open workspace; null = the account holder's own. */
  readonly active: string | null;
  readonly list: readonly Profile[];
}

export const PROFILES_KEY = 'profiles';
export const EMPTY_PROFILES: ProfilesIndex = { v: 1, active: null, list: [] };
export const MAX_PROFILES = 6;
export const MAX_LABEL = 40;

/** The vault owner for a profile: separate database, separate key. */
export const profileOwner = (owner: string, id: string | null): string =>
  id === null ? owner : `${owner}.p.${id}`;

const ID = /^[a-z0-9]{8,16}$/;

export function parseProfiles(raw: unknown): ProfilesIndex {
  if (typeof raw !== 'object' || raw === null) return EMPTY_PROFILES;
  const r = raw as Partial<ProfilesIndex>;
  if (r.v !== 1 || !Array.isArray(r.list)) return EMPTY_PROFILES;
  const list = r.list
    .filter(
      (p): p is Profile =>
        typeof p === 'object' &&
        p !== null &&
        typeof p.id === 'string' &&
        ID.test(p.id) &&
        typeof p.label === 'string' &&
        typeof p.createdAt === 'string',
    )
    .slice(0, MAX_PROFILES);
  const active =
    typeof r.active === 'string' && list.some((p) => p.id === r.active) ? r.active : null;
  return { v: 1, active, list };
}

export function cleanLabel(label: string): string | null {
  const s = label.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL);
  return s.length > 0 ? s : null;
}

/** A new random profile id from a uniform [0, 1) source. */
export function newProfileId(random: () => number): string {
  let id = '';
  for (let i = 0; i < 12; i++) id += Math.floor(random() * 36).toString(36);
  return id;
}

export function addProfile(
  idx: ProfilesIndex,
  label: string,
  id: string,
  at: string,
): ProfilesIndex | null {
  const l = cleanLabel(label);
  if (!l || idx.list.length >= MAX_PROFILES || !ID.test(id) || idx.list.some((p) => p.id === id))
    return null;
  return { ...idx, active: id, list: [...idx.list, { id, label: l, createdAt: at }] };
}

export function renameProfile(idx: ProfilesIndex, id: string, label: string): ProfilesIndex {
  const l = cleanLabel(label);
  if (!l) return idx;
  return { ...idx, list: idx.list.map((p) => (p.id === id ? { ...p, label: l } : p)) };
}

export function removeProfile(idx: ProfilesIndex, id: string): ProfilesIndex {
  return {
    ...idx,
    active: idx.active === id ? null : idx.active,
    list: idx.list.filter((p) => p.id !== id),
  };
}

export function switchProfile(idx: ProfilesIndex, id: string | null): ProfilesIndex {
  if (id !== null && !idx.list.some((p) => p.id === id)) return idx;
  return { ...idx, active: id };
}
