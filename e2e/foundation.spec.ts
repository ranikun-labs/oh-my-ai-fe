import { expect, test } from '@playwright/test';

// 제품 라우트만 검증한다. Starter 템플릿 경로(/:locale, /app/*)는 사용자에게 렌더되지 않는다.
test('product landing and direct entry render on refresh', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /Make more of AI/ })).toBeVisible();
  await page.goto('/invite');
  await expect(page.getByRole('heading', { level: 1, name: '초대 링크 확인' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: '초대 링크 확인' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('starter and unknown paths show the product not-found page', async ({ page }) => {
  for (const path of ['/ko', '/en/features', '/app', '/app/items/sample']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible();
    await expect(page.getByText('React Product Foundation')).toHaveCount(0);
  }
});
