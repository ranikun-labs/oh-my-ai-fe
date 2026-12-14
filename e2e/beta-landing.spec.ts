import { expect, test } from '@playwright/test';

test('beta landing renders one h1 and the Local Harness entry', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI를 더 쉽게');
  await expect(page.getByRole('button', { name: /로그인/ })).toBeDisabled();
});
