import type { Phi, Public } from './dataClasses';

describe('data classes', () => {
  it('keep Phi and Public distinct at compile time', () => {
    const publicText = 'trial' as Public<string>;
    // @ts-expect-error Public<string> must not be assignable to Phi<string>
    const phi: Phi<string> = publicText;
    expect(typeof phi).toBe('string');
  });
});
