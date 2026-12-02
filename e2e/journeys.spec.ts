import { test, expect } from '@playwright/test';
import { listingHtml, transitXml, walkingJson, wgGesuchtHtml } from '../server/fixtures';
import { parseListingHtml } from '../server/listings';
import { parseTransit, parseWalking } from '../server/routing';

const query = {
  origin: { lat: 48.77, lng: 9.16 },
  destination: { lat: 48.7841, lng: 9.1816 },
  mode: 'transit' as const,
};
test.beforeEach(async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.goto('/');
});

test('shows actual walking results and route geometry, then clears them when the destination changes', async ({
  page,
}) => {
  await page.route('**/api/route', (route) => route.fulfill({ json: parseWalking(walkingJson) }));
  await page.locator('.room-select').first().click();
  const planner = page.getByRole('region', { name: 'Journey planner' });
  await planner.getByRole('button', { name: 'Calculate walking route' }).click();
  await expect(planner.locator('.journey-duration')).toContainText('14 min');
  await expect(planner.locator('.journey-duration')).toContainText('1.1 km');
  await expect(page.getByText('Walking route shown on map')).toBeVisible();
  await expect(planner.getByRole('link', { name: /Google Maps/ })).toHaveAttribute(
    'href',
    /travelmode=walking/,
  );
  await planner
    .getByRole('combobox', { name: 'Destination', exact: true })
    .selectOption('reference');
  await expect(planner.locator('.journey-answer')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Clear route from map' })).toHaveCount(0);
});

test('uses a Stuttgart arrival time for transit and displays walking legs and transfers', async ({
  page,
}) => {
  let posted: any;
  await page.route('**/api/route', async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ json: parseTransit(transitXml, query) });
  });
  await page.locator('.room-select').first().click();
  const planner = page.getByRole('region', { name: 'Journey planner' });
  await planner.getByRole('button', { name: 'Public transport', exact: true }).click();
  await planner.getByRole('combobox', { name: 'When?', exact: true }).selectOption('arrive');
  await planner.getByLabel('Journey date and time in Stuttgart').fill('2027-01-12T09:00');
  await planner.getByRole('button', { name: 'Calculate transit journey' }).click();
  await expect(planner.locator('.journey-duration')).toContainText('22 min');
  expect(posted.mode).toBe('transit');
  expect(posted.time).toEqual({ kind: 'arrive', at: '2027-01-12T08:00:00.000Z' });
  await expect(planner.locator('.journey-legs')).toContainText('U9');
  await expect(planner.locator('.journey-legs')).toContainText('Walk / transfer');
});

test('keeps Google Maps and existing distances available when routing is not configured', async ({
  page,
}) => {
  await page.route('**/api/route', (route) =>
    route.fulfill({
      status: 503,
      json: { error: { message: 'Walking routes are not connected yet.' } },
    }),
  );
  await page.locator('.room-select').first().click();
  const planner = page.getByRole('region', { name: 'Journey planner' });
  await planner.getByRole('button', { name: 'Calculate walking route' }).click();
  await expect(planner.getByRole('status')).toContainText('not connected');
  await expect(planner.getByRole('link', { name: /Google Maps/ })).toBeVisible();
  await expect(page.locator('.detail-panel')).toContainText('STRAIGHT LINE');
});

test('prefills a supported listing for review and requires a location before saving', async ({
  page,
}) => {
  const source = 'https://flatsforfriendz.com/listing/offer/00000000-0000-4000-8000-000000000001';
  await page.route('**/api/listing-preview', (route) =>
    route.fulfill({ json: parseListingHtml(listingHtml, source) }),
  );
  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await page.getByRole('button', { name: 'Start from a listing' }).click();
  await page.getByLabel('Listing URL', { exact: true }).fill(source);
  await page.getByRole('button', { name: 'Read listing', exact: true }).click();
  await expect(page.getByLabel('Room title *', { exact: true })).toHaveValue(
    'A fictional room in Stuttgart',
  );
  await expect(page.getByLabel('Monthly total rent (€) *', { exact: true })).toHaveValue('580');
  await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Reported household composition')).toHaveValue('Not provided');
  await expect(page.locator('.room-card')).toHaveCount(8);
  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Latitude', { exact: true }).fill('48.77');
  await page.getByLabel('Longitude', { exact: true }).fill('9.16');
  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  await expect(page.locator('.room-card')).toHaveCount(9);
});

test('uses pasted WG-Gesucht facts without requiring the online service', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/listing-preview', (route) => {
    requests++;
    return route.abort();
  });
  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await page.getByRole('button', { name: 'Start from a listing' }).click();
  await page
    .getByLabel('Listing URL', { exact: true })
    .fill('https://www.wg-gesucht.de/my-room.html');
  await page
    .getByLabel('Or paste the listing text')
    .fill('Title: My WG room\nWarmmiete: 605 €\nRoom size: 21 m²');
  await page.getByRole('button', { name: 'Fill from pasted text' }).click();
  await expect(page.getByLabel('Room title *', { exact: true })).toHaveValue('My WG room');
  await expect(page.getByLabel('Monthly total rent (€) *', { exact: true })).toHaveValue('605');
  await expect(page.getByLabel('Original listing URL', { exact: true })).toHaveValue(
    'https://www.wg-gesucht.de/my-room.html',
  );
  expect(requests).toBe(0);
});

test('imports a wg-gesucht link with images and saves using only the house address without typing coordinates', async ({
  page,
}) => {
  const wgInput = 'http://wg-gesucht.de/wg-zimmer-in-Stuttgart-West.1234567.html';
  const wgNormalized = 'https://wg-gesucht.de/wg-zimmer-in-Stuttgart-West.1234567.html';
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route('https://img.wg-gesucht.de/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tinyPng }),
  );
  await page.route('https://wg-gesucht.de/media/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tinyPng }),
  );
  await page.route('**/api/listing-preview', (route) =>
    route.fulfill({ json: parseListingHtml(wgGesuchtHtml, wgNormalized) }),
  );
  let geocodedAddress: string | undefined;
  await page.route('**/api/geocode', async (route) => {
    geocodedAddress = route.request().postDataJSON()?.address;
    await route.fulfill({
      json: {
        location: { lat: 48.7745, lng: 9.1672 },
        displayName: 'Rotebühlstraße 80, 70178 Stuttgart',
      },
    });
  });

  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await page.getByRole('button', { name: 'Start from a listing' }).click();
  await page.getByLabel('Listing URL', { exact: true }).fill(wgInput);
  await page.getByRole('button', { name: 'Read listing', exact: true }).click();

  await expect(page.getByLabel('Room title *', { exact: true })).toHaveValue(
    'Bright room in Stuttgart-West',
  );
  await expect(page.getByLabel('Address', { exact: true })).toHaveValue(
    'Rotebühlstraße 80, 70178 Stuttgart (Stuttgart-West)',
  );
  await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('');
  await expect(page.locator('.form-image-thumb')).toHaveCount(3);

  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  expect(geocodedAddress).toBe('Rotebühlstraße 80, 70178 Stuttgart (Stuttgart-West)');
  await expect(page.locator('.room-card')).toHaveCount(9);
  await expect(page.locator('.detail-panel')).toContainText('Bright room in Stuttgart-West');
  await expect(page.locator('.detail-panel .detail-photo')).toBeVisible();
  await expect(page.locator('.photo-counter')).toContainText('1 / 3');
  await page.getByRole('button', { name: 'Next photo' }).click();
  await expect(page.locator('.photo-counter')).toContainText('2 / 3');
});

test('takes typed image URLs on save and supports local image file uploads', async ({ page }) => {
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route('https://img.example.test/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: tinyPng }),
  );

  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await page.getByLabel('Room title *', { exact: true }).fill('Photo upload room');
  await page.getByLabel('Monthly total rent (€) *', { exact: true }).fill('575');
  await page.getByLabel('Room size (m²) *', { exact: true }).fill('18');
  await page.getByLabel('Latitude', { exact: true }).fill('48.775');
  await page.getByLabel('Longitude', { exact: true }).fill('9.165');

  await page.getByLabel('Upload room photos').setInputFiles({
    name: 'room.png',
    mimeType: 'image/png',
    buffer: tinyPng,
  });
  await expect(page.locator('.form-image-thumb')).toHaveCount(1);

  await page
    .getByLabel('House & room photos', { exact: true })
    .fill('https://img.example.test/typed-without-add-click.png');

  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  await expect(page.locator('.detail-panel')).toContainText('Photo upload room');
  await expect(page.locator('.detail-panel .detail-photo')).toBeVisible();
  await expect(page.locator('.photo-counter')).toContainText('1 / 2');
});

test('compares multiple rooms with the same transit destination and departure instant', async ({
  page,
}) => {
  const posted: any[] = [];
  await page.route('**/api/route', async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({ json: parseTransit(transitXml, query) });
  });
  await page.locator('.compare-toggle').nth(0).click();
  await page.locator('.compare-toggle').nth(1).click();
  await page
    .locator('.comparison-tray')
    .getByRole('button', { name: 'Compare', exact: true })
    .click();
  const planner = page.getByRole('region', { name: 'Journey planner' });
  await planner.getByRole('button', { name: 'Public transport', exact: true }).click();
  await planner.getByRole('button', { name: 'Compare journey times' }).click();
  await expect(planner.locator('.journey-answer')).toHaveCount(2);
  expect(posted).toHaveLength(2);
  expect(posted[0].origin).not.toEqual(posted[1].origin);
  expect(posted[0].destination).toEqual(posted[1].destination);
  expect(posted[0].time).toEqual(posted[1].time);
});
