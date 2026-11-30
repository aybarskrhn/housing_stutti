import { test, expect } from '@playwright/test';
import { createDemoDataset } from '../src/data';

test.beforeEach(async ({ page }) => {
  // Avoid automated traffic to community map tiles; also exercise network failure resilience.
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.goto('/');
});

test('selects by map and card, limits comparison, and filters favorites', async ({ page }) => {
  await expect(page.locator('.room-card')).toHaveCount(8);
  await page
    .locator('.leaflet-marker-icon')
    .filter({ has: page.locator('.price-pin') })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Close room details' })).toBeVisible();
  await page.getByRole('button', { name: 'Close room details' }).click();
  await page.locator('.room-select').first().click();
  await expect(page.locator('.detail-panel')).toContainText('Your daily orbit');
  await page.getByRole('button', { name: 'Close room details' }).click();
  await page.locator('.compare-toggle').nth(0).click();
  await page.locator('.compare-toggle').nth(1).click();
  await page.locator('.compare-toggle').nth(2).click();
  await expect(page.locator('.compare-toggle').nth(3)).toBeDisabled();
  await page
    .locator('.comparison-tray')
    .getByRole('button', { name: 'Compare', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toContainText('Monthly total rent');
  await expect(page.locator('.comparison-table thead th')).toHaveCount(4);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: /Saved 2/ }).click();
  await expect(page.locator('.room-card')).toHaveCount(2);
  await page.getByRole('searchbox').fill('nothing matches this');
  await expect(page.getByText('A little too specific?')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.room-card')).toHaveCount(8);
  await expect(page.getByText(/Map tiles couldn’t load/)).toBeVisible();
});

test('adds, edits, and persists a room and a custom reference', async ({ page }) => {
  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  await page.getByLabel('Room title *', { exact: true }).fill('My real Stuttgart room');
  await page.getByLabel('Monthly total rent (€) *', { exact: true }).fill('575');
  await page.getByLabel('Room size (m²) *', { exact: true }).fill('18');
  await page.getByLabel('Neighborhood', { exact: true }).fill('Stuttgart-West');
  await page.getByRole('button', { name: 'Pick a location on the map' }).click();
  const map = page.getByRole('region', { name: 'Interactive Stuttgart room map' });
  await map.click({ position: { x: 800, y: 450 } });
  await expect(page.getByLabel('Latitude', { exact: true })).not.toHaveValue('');
  await expect(page.getByRole('button', { name: 'Add room', exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  await expect(page.locator('.detail-panel')).toContainText('My real Stuttgart room');
  await page.getByRole('button', { name: 'Edit room' }).click();
  await page.getByLabel('Monthly total rent (€) *', { exact: true }).fill('560');
  await page.getByRole('dialog').getByRole('button', { name: 'Save room', exact: true }).click();
  await page.getByRole('button', { name: 'Close room details' }).click();
  await page.getByRole('button', { name: 'Change your comparison location' }).click();
  await page.getByLabel('Place name *', { exact: true }).fill('My office');
  await page.getByLabel('Latitude', { exact: true }).fill('48.77');
  await page.getByLabel('Longitude', { exact: true }).fill('9.16');
  await page.getByRole('button', { name: 'Set your place' }).click();
  await page.reload();
  await expect(page.locator('.reference-card')).toContainText('My office');
  await page.getByRole('searchbox').fill('My real Stuttgart room');
  await expect(page.locator('.room-card')).toHaveCount(1);
  await expect(page.locator('.room-card')).toContainText('560');
});

test('validates imports before replacement and exports a round-trip backup', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":1}'),
  });
  await expect(page.getByRole('alert')).toContainText('reference');
  await expect(page.locator('.room-card')).toHaveCount(8);
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  const imported = createDemoDataset();
  imported.listings = [imported.listings[0]];
  imported.reference.name = 'Imported office';
  await page.locator('input[type=file]').setInputFiles({
    name: 'rooms.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(imported)),
  });
  await expect(page.getByRole('dialog')).toContainText('1 rooms');
  await expect(page.locator('.room-card')).toHaveCount(8);
  await page.getByRole('button', { name: 'Replace & import' }).click();
  await expect(page.locator('.room-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'My data' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^zimmer-stuttgart-.*\.json$/);
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream!) chunks.push(chunk);
  expect(JSON.parse(Buffer.concat(chunks).toString())).toEqual(imported);
});

test('preserves unreadable browser data and reports a storage write failure', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem('zimmer-stuttgart:v1', 'original unreadable backup'),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('will not be overwritten');
  await page.locator('.favorite-button').first().click();
  expect(await page.evaluate(() => localStorage.getItem('zimmer-stuttgart:v1'))).toBe(
    'original unreadable backup',
  );
  await page.evaluate(() => localStorage.removeItem('zimmer-stuttgart:v1'));
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('storage is unavailable or full');
  await expect(page.locator('.room-card')).toHaveCount(8);
});
