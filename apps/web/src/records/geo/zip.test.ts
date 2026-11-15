import { createZipIndex, normalizeZip } from './zip';

function encode(zip: string, lat: number, lon: number): string {
  const c = (v: number, offset: number) =>
    (Math.round(v * 100) + offset).toString(36).padStart(3, '0');
  return zip + c(lat, 9000) + c(lon, 18000);
}

describe('normalizeZip', () => {
  it.each([
    ['43210', '43210'],
    ['43210-1234', '43210'],
    [' 43210 ', '43210'],
    ['\t00601\n', '00601'],
  ])('accepts %j', (input, expected) => {
    expect(normalizeZip(input)).toBe(expected);
  });

  it.each([
    '',
    '   ',
    '4321',
    '432100',
    '43210-123',
    '43210-12345',
    '43210 1234',
    'abcde',
    '4321a',
  ])('rejects %j', (input) => {
    expect(normalizeZip(input)).toBeNull();
  });
});

describe('createZipIndex', () => {
  const data = [
    encode('00601', 18.180555, -66.749961),
    encode('10001', 40.750649, -73.997298),
    encode('43210', 40.006425, -83.02212),
    encode('96701', 21.39, -157.93),
    encode('99929', 56.221499, -131.923588),
  ].join('');
  const index = createZipIndex(data);

  it('reports its size', () => {
    expect(index.size).toBe(5);
    expect(createZipIndex('').size).toBe(0);
  });

  it('finds every record, including the first and last', () => {
    expect(index.lookup('00601')).toEqual({ lat: 18.18, lon: -66.75 });
    expect(index.lookup('10001')).toEqual({ lat: 40.75, lon: -74 });
    expect(index.lookup('43210')).toEqual({ lat: 40.01, lon: -83.02 });
    expect(index.lookup('96701')).toEqual({ lat: 21.39, lon: -157.93 });
    expect(index.lookup('99929')).toEqual({ lat: 56.22, lon: -131.92 });
  });

  it('returns null for unknown or malformed ZIPs', () => {
    expect(index.lookup('00000')).toBeNull();
    expect(index.lookup('43211')).toBeNull();
    expect(index.lookup('99999')).toBeNull();
    expect(index.lookup('4321')).toBeNull();
    expect(index.lookup('43210-1234')).toBeNull();
    expect(createZipIndex('').lookup('43210')).toBeNull();
  });

  it('rejects data that is not whole records', () => {
    expect(() => createZipIndex('43210abc')).toThrow();
  });
});

describe('bundled Census ZCTA table', () => {
  // Gazetteer 2024 INTPTLAT / INTPTLONG.
  const known: [string, number, number][] = [
    ['43210', 40.006425, -83.02212], // Columbus, OH
    ['10001', 40.750649, -73.997298], // New York, NY
    ['94103', 37.772983, -122.411343], // San Francisco, CA
    ['60611', 41.894742, -87.615073], // Chicago, IL
    ['77030', 29.705557, -95.401754], // Houston, TX
  ];

  it('locates known ZIPs to within 0.05 degrees', async () => {
    const { ZIP_CENTROIDS, ZIP_CENTROIDS_SOURCE } = await import('./zipCentroids.data');
    const index = createZipIndex(ZIP_CENTROIDS);
    expect(ZIP_CENTROIDS_SOURCE).toContain('Census');
    expect(index.size).toBeGreaterThan(30000);
    for (const [zip, lat, lon] of known) {
      const hit = index.lookup(zip);
      expect(hit, zip).not.toBeNull();
      expect(Math.abs((hit?.lat ?? NaN) - lat), zip).toBeLessThan(0.05);
      expect(Math.abs((hit?.lon ?? NaN) - lon), zip).toBeLessThan(0.05);
    }
    expect(index.lookup('00000')).toBeNull();
  });
});
