import { expect, test } from '@playwright/test';

test('beta landing renders one h1 and the Local Harness entry', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI를 더 쉽게');
  await expect(page.getByRole('button', { name: /로그인/ })).toBeDisabled();
});

test('landing sections follow the 7-step order and 향후 방향 blocks never show availability', async ({
  page,
}) => {
  await page.goto('/');
  // 히어로(h1)를 제외한 7단계 중 h2가 있는 6개 블록의 순서를 확인한다.
  const headings = await page.locator('section > h2').allTextContents();
  expect(headings).toEqual([
    '사용 방식은 두 가지예요',
    'Private Beta는 개발자 중심이에요',
    '지금 쓸 수 있는 것과 준비 중인 것',
    '실제로 할 수 있는 일 (F1~F6)',
    '제품 방향',
    '지금 시작하기',
  ]);
  const easy = page.getByRole('article').filter({ hasText: 'EASY START' });
  await expect(easy).toContainText('향후 방향');
  await expect(easy).not.toContainText(/사용 가능|현재 제공/);
  const direction = page.getByRole('region', { name: '제품 방향' });
  await expect(direction).not.toContainText(/사용 가능|현재 제공/);
});
