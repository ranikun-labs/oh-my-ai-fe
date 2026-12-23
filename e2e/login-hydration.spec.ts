// RPL-547: JS가 늦게 오는 동안 /login 입력이 유실되지 않는지 실제 빌드에서 확인한다.
// 운영처럼 미리 만든 HTML을 받도록 끝 슬래시를 붙여 연다(vite preview는 /login에 루트 HTML을 준다).
// 제출은 승인 Origin을 넣은 빌드에서 DEVAI_MOCK_E2E=1일 때만 확인한다. 외부 요청은 이름 해석 단계에서 막는다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const LOGIN_READY = env?.DEVAI_MOCK_E2E === '1' || env?.DEVAI_LOGIN_ONLY_E2E === '1';
const API = 'https://api.devai.ranikunlabs.com';
const ENTRY = `clientId=client_1&interactionUid=uid-1&bindingHash=${'e'.repeat(64)}&scope=docs%3Aread`;
const NOTE = 'Claude에 Dev AI 연결하기';

test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

// 화면 코드를 붙잡아 둔다. 돌려준 함수를 부르면 내려보낸다.
async function holdScripts(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/assets/*.js', async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

for (const [name, query] of [
  ['진입값 없음', ''],
  ['진입값 있음', `?${ENTRY}`],
] as const) {
  test(`${name}: 준비 전에는 입력을 막고, 준비 뒤에는 오류 없이 입력을 지킨다`, async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const release = await holdScripts(page);
    await page.goto(`/login/${query}`, { waitUntil: 'commit' });
    const id = page.getByLabel('아이디', { exact: true });
    const password = page.getByLabel('비밀번호', { exact: true });
    await expect(id).toBeDisabled();
    await expect(password).toBeDisabled();
    await expect(page.locator('main button[type="submit"]')).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Google로 계속하기' })).toHaveCount(0);

    release();
    await expect(id).toBeEnabled();
    await expect(page.getByText(NOTE)).toHaveCount(query === '' ? 0 : 1);
    await id.pressSequentially('synthetic01');
    await password.fill('synthetic-pw-123');
    await expect(id).toHaveValue('synthetic01');
    await expect(password).toHaveValue('synthetic-pw-123');
    expect(errors).toEqual([]);

    if (!LOGIN_READY) return;
    const bodies: unknown[] = [];
    await page.route(`${API}/**`, (route) => {
      bodies.push(route.request().postDataJSON());
      return route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    });
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    // 연결 요청에서 온 로그인에만 그 요청의 값이 붙는다.
    await expect
      .poll(() => bodies)
      .toEqual([
        {
          loginId: 'synthetic01',
          password: 'synthetic-pw-123',
          ...(query === '' ? {} : { interactionUid: 'uid-1' }),
        },
      ]);
  });
}

// 미리 만든 다른 화면과 SPA로 여는 화면도 같은 불일치가 없어야 한다.
test('쿼리나 해시가 붙은 다른 화면도 화면 오류가 없다', async ({ page }) => {
  const errors = collectErrors(page);
  for (const path of [
    `/?${ENTRY}`,
    `/beta/?${ENTRY}`,
    `/connect/?${ENTRY}`,
    '/connect/#disconnect',
    `/guide/?${ENTRY}`,
    `/beta/signup?${ENTRY}`,
    '/beta/verify-email',
    '/oauth/consent',
    '/oauth/disconnect?state=synthetic',
    '/invite#synthetic',
    '/login/google/complete?error=general_error',
  ]) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(errors, path).toEqual([]);
  }
});
