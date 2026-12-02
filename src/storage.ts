import { createDemoDataset } from './data';
import { CHAINS, COMPOSITIONS, type Coordinates, type Dataset } from './types';

export const STORAGE_KEY = 'zimmer-stuttgart:v1';
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;
const optionalMoney = (value: unknown) =>
  value === undefined || (typeof value === 'number' && Number.isFinite(value) && value >= 0);
export const validCoordinates = (value: unknown): value is Coordinates & Record<string, unknown> =>
  record(value) &&
  typeof value.lat === 'number' &&
  Number.isFinite(value.lat) &&
  Math.abs(value.lat) <= 90 &&
  typeof value.lng === 'number' &&
  Number.isFinite(value.lng) &&
  Math.abs(value.lng) <= 180;
export function validSourceUrl(value: string) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[a-z0-9+/=]+$/i;
export function validImageUrl(value: string) {
  const trimmed = value.trim();
  return validSourceUrl(trimmed) || SAFE_DATA_IMAGE.test(trimmed);
}
const validDate = (value: unknown) =>
  value === undefined ||
  (text(value) &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value);

export function parseDataset(raw: string): Dataset {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('This file is not valid JSON. Your existing rooms have not changed.');
  }
  if (!record(data) || data.version !== 1)
    throw new Error('Unsupported file format. Choose a version 1 zimmer. export.');
  if (
    !record(data.reference) ||
    !text(data.reference.name) ||
    !data.reference.name.trim() ||
    !validCoordinates(data.reference)
  )
    throw new Error('The reference needs a name and valid latitude/longitude.');
  if (!Array.isArray(data.listings) || !Array.isArray(data.groceryStores))
    throw new Error('The file must include listings and groceryStores arrays.');
  const roomIds = new Set<string>();
  for (const room of data.listings) {
    if (
      !record(room) ||
      !text(room.id) ||
      !room.id.trim() ||
      roomIds.has(room.id) ||
      !text(room.title) ||
      !room.title.trim() ||
      !text(room.neighborhood) ||
      !validCoordinates(room.location) ||
      !positive(room.rent) ||
      !positive(room.size) ||
      !COMPOSITIONS.includes(room.composition as never) ||
      typeof room.favorite !== 'boolean' ||
      typeof room.demo !== 'boolean'
    )
      throw new Error(
        'Each room needs a unique ID, title, neighborhood, coordinates, positive rent and size, household, favorite, and demo fields.',
      );
    if (!['baseRent', 'utilities', 'deposit'].every((key) => optionalMoney(room[key])))
      throw new Error(`Invalid cost in “${room.title}”. Costs must be non-negative numbers.`);
    if (
      !['address', 'flatmates', 'atmosphere', 'notes', 'sourceUrl'].every(
        (key) => room[key] === undefined || text(room[key]),
      )
    )
      throw new Error(`Invalid text field in “${room.title}”.`);
    if (!validDate(room.availableFrom))
      throw new Error(`Invalid availability date in “${room.title}”. Use YYYY-MM-DD.`);
    if (room.sourceUrl !== undefined && (!text(room.sourceUrl) || !validSourceUrl(room.sourceUrl)))
      throw new Error(`Invalid source link in “${room.title}”. Use an http or https URL.`);
    if (
      room.images !== undefined &&
      (!Array.isArray(room.images) ||
        !room.images.every((item) => text(item) && validImageUrl(item)))
    )
      throw new Error(
        `Invalid image link in “${room.title}”. Use http/https URLs or uploaded images.`,
      );
    roomIds.add(room.id);
  }
  const storeIds = new Set<string>();
  for (const store of data.groceryStores) {
    if (
      !record(store) ||
      !text(store.id) ||
      !store.id.trim() ||
      storeIds.has(store.id) ||
      !text(store.name) ||
      !store.name.trim() ||
      !validCoordinates(store) ||
      !CHAINS.includes(store.chain as never) ||
      typeof store.demo !== 'boolean'
    )
      throw new Error(
        'Each grocery store needs a unique ID, name, supported chain, coordinates, and demo field.',
      );
    storeIds.add(store.id);
  }
  return data as Dataset;
}

export function loadDataset(storage: Pick<Storage, 'getItem'>): { data: Dataset; error?: string } {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return { data: raw === null ? createDemoDataset() : parseDataset(raw) };
  } catch {
    return {
      data: createDemoDataset(),
      error:
        'Saved data could not be opened. Demo rooms are shown temporarily; your saved data will not be overwritten. Import a valid backup to resume saving, or export the temporary rooms to keep your changes.',
    };
  }
}

export function saveDataset(storage: Pick<Storage, 'setItem'>, data: Dataset): string | undefined {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return undefined;
  } catch {
    return 'Browser storage is unavailable or full. Changes are kept in this tab; export a backup before closing it.';
  }
}
