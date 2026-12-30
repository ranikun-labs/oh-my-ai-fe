// RPL-446: 로그인이 남은 사용자의 웹 세션 복원을 실제 빌드에서 확인한다. 모든 API는 가짜 서버다.
// 가짜 서버는 갱신 쿠키를 실제 쿠키 저장소에 두고, 회전한 토큰을 옛 토큰으로 다시 내면 로그인 전체를 폐기한다(서버 계약 D7과 같은 방향).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const LOGIN_READY = env?.DEVAI_MOCK_E2E === '1';
const API_HOST = 'api.devai.ranikunlabs.com';
const API = `https://${API_HOST}`;
const COOKIE = 'dai_rt';

test.skip(!LOGIN_READY, '로그인이 되는 빌드에서만 돈다.');
test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

interface FakeServer {
  session: boolean;
  current: string | null;
  used: Set<string>;
  calls: string[];
  failNextRefresh: number;
  reuseRejected: number;
  seq: number;
}

function newServer(): FakeServer {
  return {
    session: false,
    current: null,
    used: new Set(),
    calls: [],
    failNextRefresh: 0,
    reuseRejected: 0,
    seq: 0,
  };
}

const refreshCount = (server: FakeServer) => server.calls.filter((p) => p === 'refresh').length;

function cookieValue(cookieHeader: string | undefined): string | null {
  const hit = (cookieHeader ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));
  return hit === undefined ? null : hit.slice(COOKIE.length + 1);
}

// 컨텍스트마다 같은 가짜 서버를 붙인다. 서버 상태는 server 객체가 들고 있어 컨텍스트를 바꿔도 이어진다.
async function install(context: BrowserContext, server: FakeServer) {
  await context.route(`${API}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/').pop() ?? '';
    server.calls.push(path);
    const json = (status: number, body: unknown = {}) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const setRefreshCookie = (value: string) =>
      context.addCookies([
        {
          name: COOKIE,
          value,
          domain: API_HOST,
          path: '/',
          httpOnly: true,
          secure: true,
          sameSite: 'None',
        },
      ]);
    if (path === 'login') {
      server.session = true;
      server.seq += 1;
      server.current = `rt${server.seq}`;
      await setRefreshCookie(server.current);
      return json(200, { accessToken: `at${server.seq}` });
    }
    if (path === 'refresh') {
      if (server.failNextRefresh > 0) {
        server.failNextRefresh -= 1;
        return json(503, {});
      }
      const token = cookieValue(request.headers().cookie);
      if (server.session && token !== null && token === server.current) {
        server.used.add(token);
        server.seq += 1;
        server.current = `rt${server.seq}`;
        await setRefreshCookie(server.current);
        return json(200, { accessToken: `at${server.seq}` });
      }
      // 옛 토큰(이미 회전한 값) 재사용: 이 로그인 전체를 폐기한다.
      if (token !== null && server.used.has(token)) {
        server.reuseRejected += 1;
        server.session = false;
        server.current = null;
        await context.clearCookies({ name: COOKIE, domain: API_HOST });
      }
      return json(400, { error: 'invalid_grant' });
    }
    if (path === 'logout') {
      server.session = false;
      server.current = null;
      await context.clearCookies({ name: COOKIE, domain: API_HOST });
      return json(200, { status: 'refresh_session_closed' });
    }
    return json(404, {});
  });
}

const menuOf = (page: Page) => page.locator('header a[href="/login"]');
const menuNav = (page: Page) => page.getByRole('navigation', { name: '주요 메뉴' });

async function loginViaForm(page: Page) {
  await page.goto('/login/');
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill('synthetic-pw-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그인했어요');
}

// 로그인한 뒤 그 쿠키 저장소를 가진 새 브라우저 컨텍스트를 만든다(브라우저를 닫고 다시 여는 상황).
async function signedInContext(browser: import('@playwright/test').Browser, server: FakeServer) {
  const first = await browser.newContext({ locale: 'ko-KR' });
  await install(first, server);
  await loginViaForm(await first.newPage());
  const state = await first.storageState();
  await first.close();
  const next = await browser.newContext({ locale: 'ko-KR', storageState: state });
  await install(next, server);
  return { context: next, state };
}

test('1. 로그인 뒤 새 컨텍스트에서 홈·연결·가이드를 직접 열면 로그인이 복원된다', async ({
  browser,
}) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  for (const path of ['/', '/connect', '/guide']) {
    const before = refreshCount(server);
    const page = await context.newPage();
    await page.goto(path);
    await expect(menuOf(page)).toHaveText('내 계정');
    expect(refreshCount(server) - before).toBe(1);
    await page.close();
  }
  await context.close();
});

test('2. 로그아웃한 뒤에는 화면을 옮겨도, 옛 쿠키로 새로 열어도 복원되지 않는다', async ({
  browser,
}) => {
  const server = newServer();
  const { context, state } = await signedInContext(browser, server);
  const page = await context.newPage();
  await page.goto('/guide');
  await expect(menuOf(page)).toHaveText('내 계정');
  await menuOf(page).click();
  await page.getByRole('button', { name: '로그아웃', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그아웃했어요');
  const afterLogout = refreshCount(server);

  // 같은 탭에서 허용 화면으로 옮겨도 복원 요청이 나가지 않는다.
  await page.getByRole('link', { name: 'AI 연결', exact: true }).click();
  await expect(page).toHaveURL(/\/connect$/);
  await page.getByRole('link', { name: '사용 가이드', exact: true }).click();
  await expect(menuOf(page)).toHaveText('로그인');
  expect(refreshCount(server)).toBe(afterLogout);

  // 로그아웃 전에 저장해 둔 쿠키로 새 탭을 열면 서버가 거절하고 로그인으로 보인다.
  const stale = await browser.newContext({ locale: 'ko-KR', storageState: state });
  await install(stale, server);
  const reopened = await stale.newPage();
  await reopened.goto('/guide');
  await expect.poll(() => refreshCount(server)).toBe(afterLogout + 1);
  await expect(menuOf(reopened)).toHaveText('로그인');
  await expect(menuNav(reopened).getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  await stale.close();
  await context.close();
});

test('3. 갱신이 503이면 로그아웃으로 단정하지 않고, 다시 시도로 회복한다', async ({ browser }) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  server.failNextRefresh = 1;
  const page = await context.newPage();
  await page.goto('/guide');
  const nav = menuNav(page);
  await expect(nav.getByRole('status')).toHaveText('로그인 상태를 확인하지 못했어요');
  await expect(nav.getByRole('button', { name: '다시 시도' })).toBeVisible();
  // 서버 쪽 로그인은 그대로다. 503을 로그아웃으로 받아들이지 않았다는 뜻이다.
  expect(server.session).toBe(true);
  await nav.getByRole('button', { name: '다시 시도' }).click();
  await expect(menuOf(page)).toHaveText('내 계정');
  await expect(nav.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  await context.close();
});

test('4. 같은 컨텍스트의 두 탭이 동시에 열려도 옛 토큰을 재사용하지 않고 둘 다 로그인을 유지한다', async ({
  browser,
}) => {
  const server = newServer();
  const { context, state } = await signedInContext(browser, server);
  const [first, second] = await Promise.all([context.newPage(), context.newPage()]);
  await Promise.all([first.goto('/guide'), second.goto('/connect')]);
  await expect(menuOf(first)).toHaveText('내 계정');
  await expect(menuOf(second)).toHaveText('내 계정');
  expect(server.reuseRejected).toBe(0);

  // 가짜 서버 확인: 회전 전 쿠키(옛 토큰)를 다시 보내면 거절하고 로그인을 폐기한다.
  const old = state.cookies.find((cookie) => cookie.name === COOKIE);
  expect(old).toBeDefined();
  await context.addCookies([{ ...old!, domain: API_HOST }]);
  const status = await first.evaluate(
    async (url) =>
      (
        await fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        })
      ).status,
    `${API}/api/v1/auth/dev-ai/session/refresh`,
  );
  expect(status).toBe(400);
  expect(server.reuseRejected).toBe(1);
  await context.close();
});

test('5. 저장된 로그인이 있는 상태에서 로그인 화면은 기존처럼 한 번만 확인한다', async ({
  browser,
}) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  const page = await context.newPage();
  const before = refreshCount(server);
  await page.goto('/login/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그인했어요');
  expect(refreshCount(server) - before).toBe(1);
  await context.close();
});

// 문서 허브는 공통 머리글 확인과 허브 자체 확인이 같은 화면에서 겹친다. 같은 갱신 토큰을 두 번 쓰면 로그인이 끊기므로 한 번만 나가야 한다.
// 실제 API를 쓰는 빌드(deploy:build의 dist)에서 본다. 예시 자료 빌드는 API를 부르지 않아 이 시험의 근거가 아니다.
test('6. 문서 허브를 새 탭으로 직접 열어도 갱신 요청은 한 번만 나가고 토큰이 끊기지 않는다', async ({
  browser,
}) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  const before = refreshCount(server);
  const page = await context.newPage();
  await page.goto('/documents');
  // 허브가 실제로 그려졌는지 먼저 본다. 빈 화면이면 갱신 횟수 0이 거짓 통과가 된다.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('문서 허브');
  await page.waitForLoadState('networkidle');
  // 늦게 나가는 두 번째 갱신을 잡으려고 잠깐 기다린다.
  await page.waitForTimeout(1500);
  expect(refreshCount(server) - before).toBe(1);
  expect(server.reuseRejected).toBe(0);
  expect(server.session).toBe(true);
  await context.close();
});

// RPL-446 E-01·E-02: Web Locks가 없는 브라우저와 제외 화면으로 옮긴 뒤의 재시도를 실제 빌드에서 본다.
test('7. Web Locks가 없는 브라우저에서 두 탭이 가이드와 AI 연결을 동시에 열어도 갱신 요청이 나가지 않는다', async ({
  browser,
}) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  await context.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'locks', {
      get: () => undefined,
      configurable: true,
    });
  });
  server.calls.length = 0;
  const first = await context.newPage();
  const second = await context.newPage();
  await Promise.all([first.goto('/guide/'), second.goto('/connect/')]);
  await Promise.all([
    first.waitForLoadState('networkidle'),
    second.waitForLoadState('networkidle'),
  ]);
  expect(refreshCount(server)).toBe(0);
  await expect(menuOf(first)).toHaveText('로그인');
  await expect(first.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
});

test('8. 허용 화면에서 갱신이 503으로 실패한 뒤 제외 화면으로 옮기면 다시 시도가 없고 갱신이 늘지 않는다', async ({
  browser,
}) => {
  const server = newServer();
  const { context } = await signedInContext(browser, server);
  const page = await context.newPage();
  server.failNextRefresh = 1;
  await page.goto('/guide/');
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible();
  const before = refreshCount(server);
  // 같은 탭 안의 화면 이동(주소 바꾸기 + 뒤로 가기 신호)으로 제외 화면을 연다.
  await page.evaluate(() => {
    window.history.pushState({}, '', '/beta/signup/');
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  });
  await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  await expect(menuNav(page).getByRole('status')).toHaveCount(0);
  expect(refreshCount(server)).toBe(before);
});
