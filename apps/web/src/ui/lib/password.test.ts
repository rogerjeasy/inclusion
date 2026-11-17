import { passwordStrength } from './password';

describe('passwordStrength', () => {
  it('is zero below the minimum length', () => {
    expect(passwordStrength('', 8)).toBe(0);
    expect(passwordStrength('Ab1!xyz', 8)).toBe(0);
  });
  it('counts length, mixed case, and digits with symbols', () => {
    expect(passwordStrength('abcdefgh', 8)).toBe(1);
    expect(passwordStrength('abcdefghijkl', 8)).toBe(2);
    expect(passwordStrength('Abcdefghijkl', 8)).toBe(3);
    expect(passwordStrength('Abcdefghijk1!', 8)).toBe(4);
  });
  it('needs both a digit and a symbol for that point', () => {
    expect(passwordStrength('abcdefg1', 8)).toBe(1);
    expect(passwordStrength('abcdef1!', 8)).toBe(2);
  });
});
