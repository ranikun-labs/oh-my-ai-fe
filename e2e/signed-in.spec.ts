// RPL-519: 로그인된 화면, 메뉴, 로그아웃을 실제 빌드에서 확인한다. 로그인이 되는 빌드에서만 돈다. 모든 API는 가짜 응답이다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const LOGIN_READY = env?.DEVAI_MOCK_E2E === '1' || env?.DEVAI_LOGIN_ONLY_E2E === '1';
const SIGNUP_READY = env?.DEVAI_MOCK_E2E === '1';
const API = 'https://api.devai.ranikunlabs.com';

test.skip(!LOGIN_READY, '로그인이 되는 빌드에서만 돈다.');
test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

// 로그인 여부를 기억하는 가짜 서버. 로그아웃은 처음 몇 번 실패하게 할 수 있다.
async function mockServer(page: Page, signedIn: boolean, logoutFailures = 0) {
  const paths: string[] = [];
  let session = signedIn;
  let failures = logoutFailures;
  await page.route(`${API}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    paths.push(path);
    const reply = (status: number, body = '{}') =>
      route.fulfill({ status, contentType: 'application/json', body });
    if (path === 'logout') {
      if (failures > 0) {
        failures -= 1;
        return reply(503);
      }
      session = false;
      return reply(200, '{"status":"refresh_session_closed"}');
    }
    if (path === 'login') session = true;
    return session ? reply(200, '{"accessToken":"synthetic-access"}') : reply(400);
  });
  return paths;
}

async function expectFits(page: Page, name: string) {
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name} ${width}px`).toBeLessThanOrEqual(0);
  }
}

test('로그인하면 다음 할 일이 보이고, 새로 고쳐도 남고, 로그아웃할 수 있다', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const paths = await mockServer(page, false, 1);
  const menu = page.locator('header a[href="/login"]');
  const title = page.getByRole('heading', { level: 1 });

  // 운영처럼 미리 만든 HTML을 받도록 끝 슬래시를 붙인다.
  await page.goto('/login/');
  // 로그인 화면 헤더에는 로그인 버튼이 없다.
  await expect(menu).toHaveCount(0);
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill('synthetic-pw-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(title).toHaveText('로그인했어요');
  await expect(menu).toHaveText('내 계정');
  await expectFits(page, 'signed-in');
  // 헤더에는 회원가입이 없다(가입 입구는 로그인 화면 폼 아래 버튼이다).
  await expect(page.locator('header').getByRole('link', { name: '회원가입' })).toHaveCount(0);

  await page.reload();
  await expect(title).toHaveText('로그인했어요');
  await expect(menu).toHaveText('내 계정');

  await page.getByRole('link', { name: 'Claude에 연결하기' }).click();
  await expect(page).toHaveURL(/\/connect$/);
  await expect(menu).toHaveText('내 계정');
  await menu.click();

  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('alert')).toContainText('로그아웃하지 못했어요');
  // 실패 상태에서만 제목이 바뀐다. 다시 누르면 성공 제목으로 돌아간다.
  await expect(title).toHaveText('로그아웃하지 못했어요');
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(title).toHaveText('로그아웃했어요');
  // 로그인 화면에서는 헤더 로그인 버튼이 숨겨진다. 가입 입구는 폼 아래 버튼 또는 준비 중 안내다.
  await expect(menu).toHaveCount(0);
  await expectFits(page, 'signed-out');
  if (SIGNUP_READY) await expect(page.getByRole('link', { name: '회원가입' })).toHaveCount(1);
  else await expect(page.getByText('가입 준비 중')).toHaveCount(1);

  await page.reload();
  await expect(page.getByLabel('이메일', { exact: true })).toBeEnabled();
  await expect(title).toHaveText('로그인');
  // 화면이 먼저 맞고 요청이 조금 뒤에 기록될 수 있어 기다린다. 그 뒤에 더 나가는 요청도 없어야 한다.
  const expected = ['refresh', 'login', 'refresh', 'logout', 'logout', 'refresh'];
  await expect.poll(() => paths).toEqual(expected);
  await page.waitForTimeout(500);
  expect(paths).toEqual(expected);
  expect(errors).toEqual([]);
});

test('메뉴로 온 로그인 화면에서 본문으로 건너뛰어도 친 값이 남는다', async ({ page }) => {
  await mockServer(page, false);
  await page.goto('/guide/');
  await page.locator('header a[href="/login"]').click();
  const id = page.getByLabel('이메일', { exact: true });
  await id.fill('synthetic01');
  await page.getByRole('link', { name: '본문으로 건너뛰기' }).press('Enter');
  await expect(page).toHaveURL(/\/login#beta-main$/);
  await expect(id).toHaveValue('synthetic01');
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await expect(id).toHaveValue('synthetic01');
});

test('두 탭에서 함께 열어도 확인 요청이 겹치지 않는다', async ({ context }) => {
  let active = 0;
  let most = 0;
  let count = 0;
  await context.route(`${API}/**`, async (route) => {
    active += 1;
    count += 1;
    most = Math.max(most, active);
    await new Promise((resolve) => setTimeout(resolve, 200));
    active -= 1;
    await route.fulfill({
      contentType: 'application/json',
      body: '{"accessToken":"synthetic-access"}',
    });
  });
  const pages = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all(pages.map((page) => page.goto('/login/')));
  for (const page of pages)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그인했어요');
  expect(count).toBe(2);
  expect(most).toBe(1);
});
