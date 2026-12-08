import { expect, test } from '@playwright/test';

test('service worker serves the app offline', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('tab', { name: 'Grade' })).toBeVisible();
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return Boolean(reg?.active);
  }, { timeout: 30_000 });

  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByText('UNIT MAPPER')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Grade' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Module 1 \u00b7 Grade');
});
