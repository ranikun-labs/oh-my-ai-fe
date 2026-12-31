import { expect, test } from '@playwright/test';

import { BETA_ROUTE_PATHS } from '../src/constants/routes';

test('좁은 화면의 메뉴는 키보드로 열고 닫으며 기존 링크로 이동한다', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'desktop-1024');
  await page.goto(BETA_ROUTE_PATHS.landing);
  const nav = page.getByRole('navigation', { name: '주요 메뉴' });
  const toggle = nav.getByRole('button', { name: /메뉴 (열기|닫기)/ });
  const guide = nav.getByRole('link', { name: '사용 가이드' });
  await expect(guide).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(guide).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(guide).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(guide).toBeHidden();
  await page.keyboard.press('Space');
  await guide.click();
  await expect(page).toHaveURL(new RegExp(`${BETA_ROUTE_PATHS.guide}/?$`));
  await expect(guide).toBeHidden();
});

test('넓은 화면에서는 기존 메뉴가 보인다', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1024');
  await page.goto(BETA_ROUTE_PATHS.landing);
  const nav = page.getByRole('navigation', { name: '주요 메뉴' });
  await expect(nav.getByRole('link', { name: '사용 가이드' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'AI 연결' })).toBeVisible();
  await expect(nav.getByRole('button', { name: '메뉴 열기' })).toBeHidden();
});
