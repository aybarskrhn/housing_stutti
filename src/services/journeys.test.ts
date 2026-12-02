import { describe, expect, it } from 'vitest';
import { googleDirectionsUrl, stuttgartTimeToISO } from './journeys';
import { extractListingText, parsePrice } from './listingText';

describe('journey inputs', () => {
  it('converts Stuttgart winter and summer times independently of the visitor timezone', () => {
    expect(stuttgartTimeToISO('2027-01-12T09:00')).toBe('2027-01-12T08:00:00.000Z');
    expect(stuttgartTimeToISO('2027-07-12T09:00')).toBe('2027-07-12T07:00:00.000Z');
  });
  it('rejects nonexistent DST and invalid calendar times and selects the earlier repeated hour', () => {
    expect(() => stuttgartTimeToISO('2027-03-28T02:30')).toThrow('does not exist');
    expect(() => stuttgartTimeToISO('2027-02-31T09:00')).toThrow();
    expect(stuttgartTimeToISO('2027-10-31T02:30')).toBe('2027-10-31T00:30:00.000Z');
  });
  it('builds actual Google Maps walking and transit links without requiring credentials', () => {
    const url = new URL(
      googleDirectionsUrl({
        origin: { lat: 48.77, lng: 9.16 },
        destination: { lat: 48.7841, lng: 9.1816 },
        mode: 'transit',
      }),
    );
    expect(url.hostname).toBe('www.google.com');
    expect(url.searchParams.get('origin')).toBe('48.77,9.16');
    expect(url.searchParams.get('travelmode')).toBe('transit');
  });
});

describe('pasted listing extraction', () => {
  it('reads European and English numeric formats without confusing thousands and decimals', () => {
    expect(parsePrice('1.250,50 €')).toBe(1250.5);
    expect(parsePrice('€1,250.50')).toBe(1250.5);
    expect(parsePrice('1.250')).toBe(1250);
    expect(parsePrice('20,5')).toBe(20.5);
  });
  it('prefills explicitly labeled facts and keeps the original text for review', () => {
    const content =
      'Title: My sunny room\nWarmmiete: 590 €\nRoom size: 20 m²\nNeighborhood: Stuttgart-West\nAddress: Near Bismarckplatz';
    const preview = extractListingText(content, 'https://www.wg-gesucht.de/test');
    expect(preview.fields).toMatchObject({
      title: 'My sunny room',
      rent: 590,
      size: 20,
      neighborhood: 'Stuttgart-West',
      notes: content,
    });
    expect(preview.fields).not.toHaveProperty('location');
    expect(preview.fields).not.toHaveProperty('composition');
  });
  it('does not turn a base rent or the apartment’s total size into room facts', () => {
    const preview = extractListingText(
      'Kaltmiete: 450 €\nWhole apartment: 100 m²\nWomen and men welcome',
    );
    expect(preview.fields.rent).toBeUndefined();
    expect(preview.fields.size).toBeUndefined();
    expect(preview.fields).not.toHaveProperty('composition');
  });
  it('extracts image URLs from pasted text when explicitly included', () => {
    const preview = extractListingText(
      'Title: Sunny room\nhttps://img.wg-gesucht.de/media/up/room1.jpg\nhttps://example.com/avatar.png',
    );
    expect(preview.fields.images).toEqual(['https://img.wg-gesucht.de/media/up/room1.jpg']);
  });
});
