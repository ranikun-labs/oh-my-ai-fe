// RPL-626: 가입 화면의 안내·필수 확인란과 약관·처리방침 화면을 실제 브라우저에서 확인한다.
// 가입 열림 시험용 빌드(pnpm build:e2e-mock)에서 DEVAI_MOCK_E2E=1일 때만 돈다. 실제 서버는 부르지 않는다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const ENABLED = env?.DEVAI_MOCK_E2E === '1';
const SHOTS = env?.DEVAI_SHOTS_DIR;
const SHOT_FILTER = env?.DEVAI_SHOTS_FILTER;
const API = 'https://api.devai.ranikunlabs.com';
const PASSWORD = 'synthetic-pw-123';
const EMAIL = 'synthetic01@example.test';
const MARKER = 'synthetic-marker-0123456789';
const AGE_ERROR = '만 14세 이상인지 확인해 주세요.';
const TERMS_ERROR = '이용약관을 확인하고 동의해 주세요.';

test.skip(!ENABLED, 'DEVAI_MOCK_E2E=1과 가입 열림 시험용 빌드가 있을 때만 돈다.');
// 가짜 응답을 빠뜨려도 외부로 나가지 않게 이름 풀이를 막는다.
test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

async function mockApi(page: Page) {
  const signups: string[] = [];
  await page.route(`${API}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (status: number, body: string) =>
      route.fulfill({ status, contentType: 'application/json', body });
    if (pathname.endsWith('/dev-ai/signup')) {
      signups.push(route.request().postData() ?? '');
      return json(201, `{"status":"verification_required","signupMarker":"${MARKER}"}`);
    }
    if (pathname.endsWith('/email-verification/request')) return json(202, '{"status":"accepted"}');
    return json(404, '{"error":"NOT_FOUND"}');
  });
  return signups;
}

async function fillFields(page: Page) {
  await expect(page.getByLabel('아이디', { exact: true })).toHaveCount(0);
  await page.getByLabel('이메일', { exact: true }).fill(EMAIL);
  await page.getByLabel('비밀번호', { exact: true }).fill(PASSWORD);
  await page.getByLabel('비밀번호 확인', { exact: true }).fill(PASSWORD);
}

async function expectNoOverflow(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(extra).toBe(0);
}

async function shot(page: Page, name: string) {
  if (SHOTS && (!SHOT_FILTER || name.includes(SHOT_FILTER)))
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

for (const width of [320, 390, 1440]) {
  test(`${width}px: 확인하지 않으면 막고, 둘 다 확인하면 가입한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const signups = await mockApi(page);
    // 처리방침 버전은 화면을 연 날짜로 정해진다. 시행일이 지난 날로 고정해 시험을 돌린 날에 흔들리지 않게 한다.
    await page.clock.setFixedTime(new Date('2027-01-04T00:00:00Z'));
    await page.goto('/beta/signup');
    const age = page.getByRole('checkbox', { name: /만 14세 이상/ });
    const terms = page.getByRole('checkbox', { name: /이용약관/ });
    await expect(age).not.toBeChecked();
    await expect(terms).not.toBeChecked();
    await expectNoOverflow(page);
    await shot(page, `signup-${width}-start`);

    await fillFields(page);
    await page.getByRole('button', { name: '가입하기' }).click();
    await expect(page.getByText(AGE_ERROR)).toBeVisible();
    await expect(page.getByText(TERMS_ERROR)).toBeVisible();
    await expect(age).toBeFocused();
    await expect(age).toBeInViewport();
    // 오류 문구는 도움말과 색이 다르고, 입력칸 오류와 같은 색이다.
    const color = (id: string) =>
      page.locator(`#${id}`).evaluate((el) => getComputedStyle(el).color);
    const errorColor = await color('signup-age-error');
    expect(await color('signup-terms-error')).toBe(errorColor);
    expect(await color('signup-password-hint')).not.toBe(errorColor);
    await expectNoOverflow(page);
    await shot(page, `signup-${width}-unchecked`);
    expect(signups).toHaveLength(0);

    await page.getByText('(필수) 만 14세 이상이에요.').click();
    await page.getByRole('button', { name: '가입하기' }).click();
    await expect(terms).toBeFocused();
    expect(signups).toHaveLength(0);
    await terms.check();
    await shot(page, `signup-${width}-checked`);
    await page.getByRole('button', { name: '가입하기' }).click();

    await expect(page).toHaveURL(/\/beta\/signup\/code$/);
    await expect(page.getByLabel('인증번호 6자리')).toBeVisible();
    await expectNoOverflow(page);
    expect(signups).toHaveLength(1);
    expect(JSON.parse(signups[0])).toEqual({
      email: EMAIL,
      password: PASSWORD,
      ageConfirmed: true,
      termsAgreed: true,
      termsVersion: '1.0',
      privacyNoticeVersion: '1.1',
    });
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain('synthetic01');
    // 가입 표식은 이 탭에만 둔다.
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain(MARKER);
  });

  for (const path of ['/privacy', '/terms']) {
    test(`${width}px: ${path}가 화면 밖으로 넘치지 않는다`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        path === '/terms' ? '이용약관' : '개인정보 처리방침',
      );
      await expectNoOverflow(page);
      await shot(page, `${path.slice(1)}-${width}`);
    });
  }
}

test('키보드만으로 약관을 새 탭에서 열고, 확인한 뒤 가입한다', async ({ page, context }) => {
  const signups = await mockApi(page);
  await page.goto('/beta/signup');
  await fillFields(page);
  await page.getByRole('link', { name: '개인정보 처리방침 자세히 보기' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: /만 14세 이상/ })).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  const terms = page.getByRole('checkbox', { name: /이용약관/ });
  await expect(terms).toBeFocused();
  await page.keyboard.press('Tab');
  const opened = context.waitForEvent('page');
  await page.keyboard.press('Enter');
  const tab = await opened;
  await expect(tab.getByRole('heading', { level: 1 })).toContainText('이용약관');
  await tab.close();

  // 링크를 열어도 입력값은 그대로이고 확인란은 저절로 체크되지 않는다.
  await expect(page.getByLabel('비밀번호', { exact: true })).toHaveValue(PASSWORD);
  await expect(terms).not.toBeChecked();
  await page.keyboard.press('Shift+Tab');
  await expect(terms).toBeFocused();
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/beta\/signup\/code$/);
  await expect(page.getByLabel('인증번호 6자리')).toBeVisible();
  expect(signups).toHaveLength(1);
});
