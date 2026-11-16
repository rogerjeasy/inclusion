import {
  addProfile,
  EMPTY_PROFILES,
  MAX_PROFILES,
  newProfileId,
  parseProfiles,
  profileOwner,
  removeProfile,
  renameProfile,
  switchProfile,
} from './profiles';

const at = '2026-11-16T10:00:00Z';

describe('caregiver profiles', () => {
  it('gives every profile its own vault owner', () => {
    expect(profileOwner('u1', null)).toBe('u1');
    expect(profileOwner('u1', 'abc12345')).toBe('u1.p.abc12345');
  });

  it('adds a profile, opens it, and switches back', () => {
    const a = addProfile(EMPTY_PROFILES, '  Mom  ', 'abc12345', at);
    expect(a).toEqual({
      v: 1,
      active: 'abc12345',
      list: [{ id: 'abc12345', label: 'Mom', createdAt: at }],
    });
    expect(switchProfile(a!, null).active).toBeNull();
    expect(switchProfile(a!, 'nope0000').active).toBe('abc12345');
  });

  it('rejects empty names, bad ids, duplicates and too many profiles', () => {
    expect(addProfile(EMPTY_PROFILES, '   ', 'abc12345', at)).toBeNull();
    expect(addProfile(EMPTY_PROFILES, 'Dad', 'BAD ID', at)).toBeNull();
    const one = addProfile(EMPTY_PROFILES, 'Dad', 'abc12345', at)!;
    expect(addProfile(one, 'Dad again', 'abc12345', at)).toBeNull();
    let idx = EMPTY_PROFILES;
    for (let i = 0; i < MAX_PROFILES; i++) idx = addProfile(idx, `P${i}`, `id${i}00000`, at)!;
    expect(addProfile(idx, 'One more', 'zzz99999', at)).toBeNull();
  });

  it('renames and removes; removing the open profile returns to your own workspace', () => {
    const one = addProfile(EMPTY_PROFILES, 'Dad', 'abc12345', at)!;
    expect(renameProfile(one, 'abc12345', 'Father').list[0]?.label).toBe('Father');
    expect(renameProfile(one, 'abc12345', ' ').list[0]?.label).toBe('Dad');
    expect(removeProfile(one, 'abc12345')).toEqual({ v: 1, active: null, list: [] });
  });

  it('parses stored data defensively', () => {
    expect(parseProfiles(null)).toEqual(EMPTY_PROFILES);
    expect(
      parseProfiles({
        v: 1,
        active: 'gone0000',
        list: [
          { id: 'abc12345', label: 'Mom', createdAt: at },
          { id: 'x', label: 1 },
        ],
      }),
    ).toEqual({ v: 1, active: null, list: [{ id: 'abc12345', label: 'Mom', createdAt: at }] });
  });

  it('makes 12-character base-36 ids', () => {
    expect(newProfileId(() => 0.5)).toMatch(/^[a-z0-9]{12}$/);
  });
});
