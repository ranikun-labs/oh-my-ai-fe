// RPL-633: 문서 허브 화면. 데이터는 모두 가짜라 실제 서버 검증이 아니다.
// 켠 시험은 VITE_DEVAI_DOCUMENT_HUB_ENABLED=true로 만든 pnpm build:e2e-mock 결과에서 DEVAI_DOCUMENT_HUB_E2E=1일 때만 돈다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const HUB_ON = env?.DEVAI_DOCUMENT_HUB_E2E === '1';

// 시험 서버의 언어 환경이 비어 있으면 Chromium이 한글 파일 이름을 download로 바꾼다.
test.use({ launchOptions: { env: { ...env, LC_ALL: 'C.UTF-8' } as Record<string, string> } });

// 로그인 응답만 흉내 낸다. 문서 허브 데이터는 빌드 안의 가짜 구현이다.
async function login(page: Page) {
  await page.route('https://api.devai.ranikunlabs.com/**', (route) =>
    route.request().url().endsWith('/session/login')
      ? route.fulfill({
          contentType: 'application/json',
          body: '{"accessToken":"synthetic-access"}',
        })
      : route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/login');
  await page.getByLabel('아이디', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill('synthetic-pw-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.locator('main')).toContainText('로그인했어요');
}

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
    await login(page);
    await page.getByRole('link', { name: '문서 허브', exact: true }).click();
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

  test('로그인 전에는 메뉴가 없고, 주소로 오면 로그인을 안내한다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/documents"]')).toHaveCount(0);
    await page.goto('/documents');
    await expect(page.getByRole('heading', { name: '로그인하면 볼 수 있어요' })).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: '로그인하기' })).toBeVisible();
  });

  test('쓰던 글이 있으면 뒤로·앞으로 가기와 메뉴에서 한 번 더 묻는다', async ({ page }) => {
    const text = page.getByLabel('내용');
    const ask = page.getByRole('dialog', { name: '쓰던 글을 버리고 나갈까요?' });
    const stay = page.getByRole('button', { name: '계속 쓰기' });
    await page.goto('/documents?mock=normal');
    // 앞으로 갈 자리를 남겨 두고 새 문서로 돌아온다.
    await page.getByRole('link', { name: '새 문서' }).click();
    await expect(text).toBeVisible();
    await page.getByRole('navigation').getByRole('link', { name: '사용 가이드' }).click();
    await expect(page).toHaveURL(/\/guide$/);
    await page.goBack();
    await text.fill('쓰던 글');

    for (const move of [
      () => page.evaluate(() => window.history.back()),
      () => page.evaluate(() => window.history.forward()),
      () => page.getByRole('navigation').getByRole('link', { name: 'AI 연결' }).click(),
    ]) {
      await move();
      await expect(ask).toBeVisible();
      await expect(page).toHaveURL(/\/documents\/new$/);
      await stay.click();
      await expect(ask).toHaveCount(0);
      await expect(text).toHaveValue('쓰던 글');
    }

    await page.evaluate(() => window.history.back());
    await page.getByRole('button', { name: '버리고 나가기' }).click();
    await expect(page).toHaveURL(/\/documents\?mock=normal$/);
    await expect(page.getByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
  });

  test('저장한 뒤에는 묻지 않고, 원문을 파일로 내려받는다', async ({ page }) => {
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: '새 문서' }).click();
    await page.getByLabel('제목', { exact: true }).fill('a/b: 원문');
    await page.getByLabel('내용').fill('# 그대로\n<b>글자</b>');
    await page.getByRole('button', { name: '저장하기' }).click();
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: '파일로 내려받기' }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('a b 원문.md');
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString('utf8')).toBe('# 그대로\n<b>글자</b>');
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('표는 표 안에서만 옆으로 넘어가고, 미리보기는 쓰던 글을 남긴다', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== '127.0.0.1') outside.push(request.url());
    });
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: /전기 요금/ }).click();
    const table = page.getByRole('region', { name: '표' });
    await expect(table).toBeVisible();
    const pageOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await pageOverflow()).toBeLessThanOrEqual(0);
    if ((page.viewportSize()?.width ?? 0) < 400)
      expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeGreaterThan(0);

    await page.getByRole('link', { name: '수정', exact: true }).click();
    const text = page.getByLabel('내용');
    await text.fill('![그림](https://example.com/a.png)\n\n<img src="https://example.com/b.png">');
    await page.getByRole('button', { name: '미리보기' }).click();
    await expect(page.getByText('(그림: 그림, https://example.com/a.png)')).toBeVisible();
    await expect(text).toBeHidden();
    await page.getByRole('button', { name: '이어서 쓰기' }).click();
    await expect(text).toHaveValue(/a\.png/);
    expect(await pageOverflow()).toBeLessThanOrEqual(0);
    expect(outside).toEqual([]);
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
