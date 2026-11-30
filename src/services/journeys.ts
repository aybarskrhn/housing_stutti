import type { RouteRequest } from './types';

export const durationLabel = (seconds: number) => {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
export const stuttgartClock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: 'Europe/Berlin',
    hour: '2-digit',
    minute: '2-digit',
  });

// Compare all possible current Berlin offsets rather than using the visitor's device timezone.
// For the repeated autumn hour, consistently choose the earlier occurrence.
export function stuttgartTimeToISO(local: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))
    throw new Error('Choose a valid date and time.');
  const [year, month, day, hour, minute] = local.match(/\d+/g)!.map(Number);
  const utc = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const candidates = [2, 1]
    .map((offset) => new Date(utc - offset * 3600000))
    .filter((date) => formatter.format(date).replace(' ', 'T') === local);
  if (!candidates.length)
    throw new Error('That time does not exist in Stuttgart. Choose another date or time.');
  return candidates[0].toISOString();
}

export function googleDirectionsUrl(query: RouteRequest): string {
  const url = new URL('https://www.google.com/maps/dir/');
  url.search = new URLSearchParams({
    api: '1',
    origin: `${query.origin.lat},${query.origin.lng}`,
    destination: `${query.destination.lat},${query.destination.lng}`,
    travelmode: query.mode,
  }).toString();
  return url.href;
}
