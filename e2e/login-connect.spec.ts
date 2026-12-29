// RPL-446: 이미 가입한 사람의 이메일 인증, 로그인, Claude 연결이 끝까지 가는지 확인한다.
// 시험용 빌드(pnpm build:e2e-mock)에서 DEVAI_MOCK_E2E=1일 때만 돈다. 모든 API는 가짜 응답이다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const API = 'https://api.devai.ranikunlabs.com';
const NONCE = 'n'.repeat(43);
const ENTRY = `?clientId=devai-claude&interactionUid=uid-1&bindingHash=${'b'.repeat(64)}&scope=dev-ai.read`;

test.skip(env?.DEVAI_MOCK_E2E !== '1', '승인된 주소를 넣은 시험용 빌드에서만 돈다.');
test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

// 서버를 흉내 낸다. 인증을 마치기 전에는 로그인을 거절한다. 불린 경로를 순서대로 돌려준다.
// 로그인 화면을 열 때의 남은 로그인 확인은 거절하고 checks에 따로 센다.
async function mockServer(
  page: Page,
  verified: boolean,
  resend: 202 | 403 | 503 = 202,
  checks: string[] = [],
) {
  const paths: string[] = [];
  let done = verified;
  await page.route(`${API}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1/auth/dev-ai', '');
    if (path === '/session/refresh') {
      checks.push(path);
      return route.fulfill({ status: 400, contentType: 'application/json', body: '{}' });
    }
    paths.push(path);
    const reply = (status: number, body: string) =>
      route.fulfill({ status, contentType: 'application/json', body });
    if (path === '/email-verification/request')
      return reply(resend, resend === 202 ? '{"status":"accepted"}' : '{}');
    if (path === '/email-verification/confirm') {
      done = true;
      return reply(200, '{"status":"verified"}');
    }
    if (path === '/session/login')
      return done ? reply(200, '{"accessToken":"synthetic-access"}') : reply(401, '{}');
    if (path === '/consent/token')
      return reply(
        200,
        '{"consentToken":"synthetic-consent","expiresIn":300,"client":{"name":"Claude","scopes":"dev-ai.read"}}',
      );
    if (path === '/consent/confirm')
      return reply(200, `{"nonce":"${NONCE}","expiresAt":4102444800}`);
    return reply(404, '{}');
  });
  return paths;
}

async function login(page: Page) {
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill('synthetic-pw-123');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
}

async function resendAndVerify(page: Page) {
  await page.getByRole('button', { name: '인증번호 다시 받기' }).click();
  await expect(page.locator('main')).toContainText('요청을 접수했어요');
  await page.getByLabel('인증번호 6자리').fill('123456');
  await page.getByRole('button', { name: '인증하기' }).click();
  await expect(page.getByText('이메일 인증이 끝났어요')).toBeVisible();
  await page.getByRole('link', { name: '로그인 화면으로' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await login(page);
  await expect(page.locator('main')).toContainText('로그인했어요');
}

test('인증을 못 마친 이용자가 로그인 실패 뒤 인증을 끝내고 로그인한다', async ({ page }) => {
  const paths = await mockServer(page, false);
  await page.goto('/login');
  await login(page);
  await page.getByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' }).click();
  await expect(page).toHaveURL(/\/beta\/verify-email$/);
  await expect(page.getByLabel('아이디', { exact: true })).toHaveValue('synthetic01');
  await resendAndVerify(page);
  expect(paths).toEqual([
    '/session/login',
    '/email-verification/request',
    '/email-verification/confirm',
    '/session/login',
  ]);
});

test('인증 화면은 직접 주소와 새로고침, 가입 화면의 링크로도 열려 인증을 끝낼 수 있다', async ({
  page,
}) => {
  const paths = await mockServer(page, false);
  await page.goto('/beta/signup');
  await page.getByRole('link', { name: '이메일 인증하기' }).click();
  await expect(page).toHaveURL(/\/beta\/verify-email$/);
  await page.goto('/beta/verify-email');
  await page.reload();
  await page.getByLabel('아이디', { exact: true }).fill('synthetic01');
  await resendAndVerify(page);
  expect(paths).toEqual([
    '/email-verification/request',
    '/email-verification/confirm',
    '/session/login',
  ]);
});

for (const status of [403, 503] as const) {
  test(`재발송이 거부되면(${status}) 정직하게 알리고, 이미 받은 번호로는 인증을 끝낸다`, async ({
    page,
  }) => {
    const paths = await mockServer(page, false, status);
    await page.goto('/beta/verify-email');
    await page.getByLabel('아이디', { exact: true }).fill('synthetic01');
    await page.getByRole('button', { name: '인증번호 다시 받기' }).click();
    await expect(page.locator('main')).toContainText('새 인증번호 요청을 처리하지 못했어요');
    await expect(page.locator('main')).not.toContainText('접수했어요');
    await page.getByLabel('인증번호 6자리').fill('123456');
    await page.getByRole('button', { name: '인증하기' }).click();
    await expect(page.getByText('이메일 인증이 끝났어요')).toBeVisible();
    expect(paths).toEqual(['/email-verification/request', '/email-verification/confirm']);
  });
}

test('Claude에서 온 이용자가 로그인하고 허용을 마친다', async ({ page }) => {
  const paths = await mockServer(page, true);
  let returned = '';
  await page.route('https://oauth.devai.ranikunlabs.com/**', async (route) => {
    returned = route.request().url();
    await route.fulfill({ contentType: 'text/html', body: '<h1>synthetic oauth</h1>' });
  });
  await page.goto(`/login${ENTRY}`);
  await login(page);
  await expect(page.getByText('요청 앱', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '허용하기' }).click();
  await expect(page.getByRole('heading', { name: 'synthetic oauth' })).toBeVisible();
  expect(new URL(returned).searchParams.get('nonce')).toBe(NONCE);
  expect(paths).toEqual(['/session/login', '/consent/token', '/consent/confirm']);
});

test('허용 화면을 새로고침해도 다시 로그인하면 같은 허용 화면으로 돌아온다', async ({ page }) => {
  const paths = await mockServer(page, true);
  await page.goto(`/login${ENTRY}`);
  await login(page);
  await expect(page.getByText('요청 앱', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: '로그인하러 가기' }).click();
  expect(new URL(page.url()).searchParams.get('scope')).toBe('dev-ai.read');
  await login(page);
  await expect(page.getByRole('button', { name: '허용하기' })).toBeEnabled();
  expect(paths).toEqual(['/session/login', '/consent/token', '/session/login', '/consent/token']);
});
