import { HBF } from './data';
import type { Chain, Coordinates, Dataset, Filters, GroceryStore, Listing } from './types';

export const DEFAULT_FILTERS: Filters = {
  query: '',
  maxRent: '',
  minSize: '',
  composition: '',
  favoritesOnly: false,
  sort: 'reference',
};
export const euro = (value: number) =>
  new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(value);
export const distanceLabel = (km: number) =>
  km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
export const availableLabel = (date?: string) =>
  date
    ? new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'Not provided';

export function distance(a: Coordinates, b: Coordinates): number {
  const radians = (value: number) => (value * Math.PI) / 180;
  const term =
    Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(Math.min(1, term)), Math.sqrt(Math.max(0, 1 - term)));
}

export function nearestStore(
  location: Coordinates,
  stores: GroceryStore[],
  chain?: Chain,
): { store: GroceryStore; km: number } | undefined {
  let nearest: { store: GroceryStore; km: number } | undefined;
  for (const store of stores) {
    if (chain && chain !== store.chain) continue;
    const km = distance(location, store);
    if (!nearest || km < nearest.km) nearest = { store, km };
  }
  return nearest;
}

export function filterListings(data: Dataset, filters: Filters): Listing[] {
  const query = filters.query.trim().toLocaleLowerCase();
  const filtered = data.listings.filter(
    (room) =>
      (!query ||
        `${room.title} ${room.neighborhood} ${room.address ?? ''} ${room.flatmates ?? ''} ${room.atmosphere ?? ''} ${room.notes ?? ''}`
          .toLocaleLowerCase()
          .includes(query)) &&
      (!filters.maxRent || room.rent <= Number(filters.maxRent)) &&
      (!filters.minSize || room.size >= Number(filters.minSize)) &&
      (!filters.composition || room.composition === filters.composition) &&
      (!filters.favoritesOnly || room.favorite),
  );
  const value = (room: Listing): number => {
    switch (filters.sort) {
      case 'rent':
        return room.rent;
      case 'size':
        return -room.size;
      case 'hbf':
        return distance(room.location, HBF);
      case 'grocery':
        return nearestStore(room.location, data.groceryStores)?.km ?? Infinity;
      default:
        return distance(room.location, data.reference);
    }
  };
  return filtered.sort((a, b) => value(a) - value(b) || a.title.localeCompare(b.title));
}

export function toggleComparison(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : ids.length < 3 ? [...ids, id] : ids;
}
