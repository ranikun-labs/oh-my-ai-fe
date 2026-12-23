// RPL-633: 문서 허브 화면. 데이터는 모두 가짜라 실제 서버 검증이 아니다.
// 켠 시험은 VITE_DEVAI_DOCUMENT_HUB_ENABLED=true로 만든 pnpm build:e2e-mock 결과에서 DEVAI_DOCUMENT_HUB_E2E=1일 때만 돈다.
import { expect, test } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const HUB_ON = env?.DEVAI_DOCUMENT_HUB_E2E === '1';

test('꺼진 빌드에는 문서 허브 메뉴도 주소도 없다', async ({ page }) => {
  test.skip(HUB_ON, '꺼진 빌드에서만 돈다.');
  for (const path of ['/', '/connect', '/login']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href^="/documents"]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('문서 허브');
  }
  await page.goto('/documents');
  await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible();
});

test.describe('켠 시험용 빌드', () => {
  test.skip(!HUB_ON, '문서 허브를 켠 시험용 빌드에서만 돈다.');

  test('메뉴로 들어가 글을 쓰고 고치고 옮기고 지운다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await page.getByRole('link', { name: '문서 허브' }).click();
    await page.getByRole('link', { name: '새 문서' }).click();
    await page.getByLabel('제목', { exact: true }).fill('시험 글');
    await page.getByLabel('내용').fill('# 큰 제목\n\n<img src=x onerror=alert(1)>');
    await page.getByRole('button', { name: '저장하기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '시험 글' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '큰 제목' })).toBeVisible();
    await expect(page.locator('main img')).toHaveCount(0);

    await page.getByRole('link', { name: '수정', exact: true }).click();
    await page.getByLabel('제목', { exact: true }).fill('고친 글');
    await page.getByRole('button', { name: '저장하기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '고친 글' })).toBeVisible();

    await page.getByRole('button', { name: '이동', exact: true }).click();
    await page.getByLabel('여행').check();
    await page.getByRole('button', { name: '옮기기' }).click();
    await expect(page.getByText('문서를 옮겼어요.')).toBeVisible();

    const remove = page.getByRole('button', { name: '삭제', exact: true });
    await remove.click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(remove).toBeFocused();
    await remove.click();
    await page.getByRole('button', { name: '삭제하기' }).click();
    await expect(page.getByText('문서를 삭제했어요.')).toBeVisible();
    await expect(page.getByRole('link', { name: /고친 글/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('어떤 상태에서도 가로로 넘치지 않는다', async ({ page }) => {
    for (const state of ['normal', 'empty', 'full', 'offline', 'signed-out', 'forbidden']) {
      await page.goto(`/documents?mock=${state}`);
      await expect(
        page.getByRole('heading', { level: 2 }).or(page.locator('.dh-list')).first(),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    }
  });
});
