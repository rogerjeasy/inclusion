import { fold, matchesAll } from './search';

describe('search', () => {
  it('ignores case and accents', () => {
    expect(fold('Hôpital ÉTUDE')).toBe('hopital etude');
    expect(matchesAll('Données de santé', 'donnees SANTE')).toBe(true);
  });
  it('needs every word, in any order', () => {
    expect(matchesAll('Do I need an account?', 'account need')).toBe(true);
    expect(matchesAll('Do I need an account?', 'account offline')).toBe(false);
  });
  it('matches everything for an empty query', () => {
    expect(matchesAll('anything', '   ')).toBe(true);
  });
});
