import { describe, expect, it } from 'vitest';
import { createDemoDataset, HBF } from './data';
import {
  DEFAULT_FILTERS,
  distance,
  distanceLabel,
  filterListings,
  nearestStore,
  toggleComparison,
} from './domain';

describe('geographical comparisons', () => {
  it('calculates a known London–Paris distance and handles identical and antipodal points', () => {
    expect(distance({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 })).toBeCloseTo(
      343.557,
      1,
    );
    expect(distance(HBF, HBF)).toBe(0);
    expect(distance({ lat: 0, lng: 0 }, { lat: 0, lng: 180 })).toBeCloseTo(Math.PI * 6371.0088, 4);
  });
  it('finds the closest store for a chain and supports missing supermarket data', () => {
    const data = createDemoDataset();
    expect(nearestStore({ lat: 48.773, lng: 9.157 }, data.groceryStores)?.store.id).toBe('g1');
    expect(nearestStore(HBF, data.groceryStores, 'REWE')?.store.id).toBe('g3');
    expect(nearestStore(HBF, [], 'Aldi')).toBeUndefined();
    expect(
      nearestStore(
        HBF,
        data.groceryStores.filter((store) => store.chain !== 'Aldi'),
        'Aldi',
      ),
    ).toBeUndefined();
  });
  it('recalculates ordering and distances when the reference changes, keeping Hbf fixed', () => {
    const data = createDemoDataset();
    const first = filterListings(data, DEFAULT_FILTERS)[0];
    const last = data.listings.find((room) => room.id === 'demo-8')!;
    const oldStationDistance = distance(last.location, HBF);
    data.reference = { name: 'My office', ...last.location };
    expect(filterListings(data, DEFAULT_FILTERS)[0].id).toBe(last.id);
    expect(distance(last.location, data.reference)).toBe(0);
    expect(distance(last.location, HBF)).toBe(oldStationDistance);
    expect(first.id).not.toBe(last.id);
  });
  it('formats meters and kilometers explicitly', () => {
    expect(distanceLabel(0)).toBe('0 m');
    expect(distanceLabel(0.35)).toBe('350 m');
    expect(distanceLabel(1.25)).toBe('1.3 km');
  });
});

describe('shortlisting', () => {
  it('combines rent, size, household, favorites, and case-insensitive search', () => {
    const data = createDemoDataset();
    const filters = {
      ...DEFAULT_FILTERS,
      query: ' WEST ',
      maxRent: '600',
      minSize: '19',
      composition: 'Mixed' as const,
      favoritesOnly: true,
    };
    expect(filterListings(data, filters).map((room) => room.id)).toEqual(['demo-1']);
    expect(filterListings(data, { ...filters, maxRent: '400' })).toEqual([]);
  });
  it('sorts by costs and size without mutating saved listing order', () => {
    const data = createDemoDataset();
    const original = data.listings.map((room) => room.id);
    expect(filterListings(data, { ...DEFAULT_FILTERS, sort: 'rent' })[0].rent).toBe(430);
    expect(filterListings(data, { ...DEFAULT_FILTERS, sort: 'size' })[0].size).toBe(24);
    expect(data.listings.map((room) => room.id)).toEqual(original);
    expect(
      filterListings({ ...data, groceryStores: [] }, { ...DEFAULT_FILTERS, sort: 'grocery' }),
    ).toHaveLength(8);
  });
  it('limits comparison to three rooms, while allowing removal and replacement', () => {
    let ids: string[] = [];
    for (const id of ['one', 'two', 'three', 'four']) ids = toggleComparison(ids, id);
    expect(ids).toEqual(['one', 'two', 'three']);
    ids = toggleComparison(ids, 'two');
    expect(toggleComparison(ids, 'four')).toEqual(['one', 'three', 'four']);
  });
});
