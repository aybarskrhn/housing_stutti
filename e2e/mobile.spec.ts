import { test, expect } from '@playwright/test';

test('switches map/list, opens details, compares rooms, and keeps forms within the screen', async ({
  page,
}) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Interactive Stuttgart room map' })).toBeVisible();
  await expect(page.locator('.shortlist-panel')).toBeHidden();
  await page.locator('.mobile-view-toggle').getByRole('button', { name: /Rooms/ }).click();
  await expect(page.locator('.shortlist-panel')).toBeVisible();
  await page.locator('.room-select').first().click();
  await expect(page.locator('.detail-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Calculate walking route' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Close room details' })).toBeInViewport();
  await page.getByRole('button', { name: 'Close room details' }).click();
  await page.locator('.compare-toggle').first().click();
  await page
    .locator('.comparison-tray')
    .getByRole('button', { name: 'Compare', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('.comparison-scroll')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('button', { name: 'Add room', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
