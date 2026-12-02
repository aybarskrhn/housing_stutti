import type { Coordinates, Listing } from '../types';

export type TravelMode = 'walking' | 'transit';
export type RouteRequest = {
  origin: Coordinates;
  destination: Coordinates;
  mode: TravelMode;
  time?: { kind: 'depart' | 'arrive'; at: string };
};
export type JourneyLeg = {
  mode: 'walk' | 'transit';
  label: string;
  from?: string;
  to?: string;
  line?: string;
  departure?: string;
  arrival?: string;
  durationSeconds?: number;
};
export type Journey = {
  mode: TravelMode;
  durationSeconds: number;
  distanceMeters?: number;
  departure?: string;
  arrival?: string;
  transfers?: number;
  legs: JourneyLeg[];
  geometry?: Coordinates[];
  provider: string;
  attribution: string;
  fetchedAt: string;
  warnings: string[];
};
export type ListingPreview = {
  fields: Partial<
    Pick<
      Listing,
      | 'title'
      | 'neighborhood'
      | 'address'
      | 'rent'
      | 'size'
      | 'baseRent'
      | 'utilities'
      | 'deposit'
      | 'availableFrom'
      | 'notes'
      | 'sourceUrl'
      | 'images'
      | 'location'
    >
  >;
  warnings: string[];
  provider: 'flatsforfriendz' | 'wg-gesucht' | 'pasted text';
};
export type GeocodeResult = {
  location: Coordinates;
  displayName?: string;
};
