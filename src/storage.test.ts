import { describe, expect, it } from 'vitest';
import { createDemoDataset } from './data';
import { loadDataset, parseDataset, saveDataset, STORAGE_KEY, validCoordinates } from './storage';

describe('JSON data boundary', () => {
  it('round-trips listings, missing optional values, favorites, reference, and grocery fixtures', () => {
    const data = createDemoDataset();
    data.reference.name = 'My office';
    expect(parseDataset(JSON.stringify(data))).toEqual(data);
    expect(data.listings[7].flatmates).toBeUndefined();
    expect(
      parseDataset(JSON.stringify({ ...data, listings: [], groceryStores: [] })).listings,
    ).toEqual([]);
  });
  it.each(['{oops', 'null', '[]', '{"version":2}'])(
    'rejects malformed or unsupported files: %s',
    (raw) => {
      expect(() => parseDataset(raw)).toThrow();
    },
  );
  it('rejects duplicate IDs, invalid required values, coordinates, costs, and impossible dates', () => {
    const mutations = [
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[1].id = data.listings[0].id;
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].location.lat = 91;
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].rent = -1;
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].size = 0;
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].deposit = -10;
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].availableFrom = '2027-02-31';
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.listings[0].title = ' ';
      },
      (data: ReturnType<typeof createDemoDataset>) => {
        data.groceryStores[1].id = data.groceryStores[0].id;
      },
    ];
    for (const mutate of mutations) {
      const data = createDemoDataset();
      mutate(data);
      expect(() => parseDataset(JSON.stringify(data))).toThrow();
    }
    expect(validCoordinates({ lat: NaN, lng: 9 })).toBe(false);
    expect(validCoordinates({ lat: 48, lng: Infinity })).toBe(false);
  });
  it('accepts web source links and rejects executable URLs', () => {
    const data = createDemoDataset();
    data.listings[0].sourceUrl = 'https://www.wg-gesucht.de/example';
    expect(parseDataset(JSON.stringify(data)).listings[0].sourceUrl).toContain('wg-gesucht');
    for (const url of ['javascript:alert(1)', 'data:text/html,test', 'not a url']) {
      data.listings[0].sourceUrl = url;
      expect(() => parseDataset(JSON.stringify(data))).toThrow(/source link/);
    }
    data.listings[0].sourceUrl = 'https://www.wg-gesucht.de/example';
    data.listings[0].images = [
      'https://img.wg-gesucht.de/room-1.jpg',
      'data:image/png;base64,iVBORw0KGgo=',
    ];
    expect(parseDataset(JSON.stringify(data)).listings[0].images).toEqual([
      'https://img.wg-gesucht.de/room-1.jpg',
      'data:image/png;base64,iVBORw0KGgo=',
    ]);
    for (const bad of [
      'javascript:alert(1)',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html,test',
    ]) {
      data.listings[0].images = [bad];
      expect(() => parseDataset(JSON.stringify(data))).toThrow(/image link/);
    }
  });
});

describe('local persistence', () => {
  it('seeds only a missing dataset and preserves an intentionally empty shortlist', () => {
    expect(loadDataset({ getItem: () => null }).data.listings).toHaveLength(8);
    const empty = { ...createDemoDataset(), listings: [] };
    expect(loadDataset({ getItem: () => JSON.stringify(empty) }).data.listings).toEqual([]);
  });
  it('surfaces corrupt data and read failures without writing over a backup', () => {
    const loaded = loadDataset({ getItem: () => 'broken saved text' });
    expect(loaded.error).toContain('will not be overwritten');
    expect(loaded.data.listings).toHaveLength(8);
    expect(
      loadDataset({
        getItem: () => {
          throw new Error('Denied');
        },
      }).error,
    ).toBeTruthy();
  });
  it('saves versioned data, reloads it, and reports quota failures', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };
    const data = createDemoDataset();
    data.listings[0].favorite = false;
    expect(saveDataset(storage, data)).toBeUndefined();
    expect(values.has(STORAGE_KEY)).toBe(true);
    expect(loadDataset(storage).data).toEqual(data);
    expect(
      saveDataset(
        {
          setItem: () => {
            throw new Error('Quota exceeded');
          },
        },
        data,
      ),
    ).toContain('export a backup');
  });
});
