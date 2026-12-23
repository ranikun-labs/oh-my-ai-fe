import { expect, test } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const LOGIN_READY = env?.DEVAI_MOCK_E2E === '1' || env?.DEVAI_LOGIN_ONLY_E2E === '1';

test('Dev AI home renders one h1 and the approved hero title', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Make more of AI.');
  // 변수 없는 빌드는 로그인 버튼을 막고, 로그인이 되는 빌드는 로그인 화면으로 연결한다.
  const header = page.locator('header');
  if (LOGIN_READY)
    await expect(header.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
  else await expect(header.getByRole('button', { name: /로그인/ })).toBeDisabled();
});

test('home sections follow the approved order and only Claude web is shown as available', async ({
  page,
}) => {
  await page.goto('/');
  const sectionIds = await page
    .locator('main > section')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-labelledby')));
  expect(sectionIds).toEqual([
    'hero-title',
    'moments-title',
    'deeper-title',
    'start-title',
    'future-title',
    'faq-title',
  ]);
  // 가입이 열린 빌드의 첫 화면에서만 Claude 웹을 쓸 수 있다고 말한다. 다른 곳과 다른 AI에는 쓰지 않는다.
  const open = env?.DEVAI_MOCK_E2E === '1';
  await expect(page.getByText(/사용 가능/)).toHaveCount(open ? 1 : 0);
  if (open)
    await expect(page.locator('main')).toContainText('Claude 웹에서 사용 가능, ChatGPT는 준비 중');
  await expect(page.locator('body')).not.toContainText('현재 제공');
});

test('home links to no external repository, README, or install guide', async ({ page }) => {
  await page.goto('/');
  const hrefs = await page
    .locator('a')
    .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''));
  // 동일 Origin 경로(/...)와 같은 페이지 fragment(#...)만 허용한다. 외부 URL·mailto는 거부한다.
  const isInternal = (href: string) =>
    href.startsWith('#') || (href.startsWith('/') && !href.startsWith('//'));
  const external = hrefs.filter((href) => !isInternal(href));
  expect(external).toEqual([]);
  await expect(page.locator('body')).not.toContainText(/Local Harness|설치 가이드|대신 수행/);
});

test('home states that the connected AI writes the text and code', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main')).toContainText('글과 코드는 연결한 AI가 씁니다.');
});

test('skip link becomes visible when it receives keyboard focus', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: '본문으로 건너뛰기' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const box = await skip.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(1);
});

test('home does not show the internal F1~F6 status table', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/\bF[1-6]\b/)).toHaveCount(0);
});

test('direct load and reload of /guide keeps the guide heading', async ({ page }) => {
  await page.goto('/guide');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dev AI와 일하는 방법');
  const response = await page.reload();
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dev AI와 일하는 방법');
});

// 390·1024·1440에서 가로 넘침이 없어야 한다. 넘치면 scrollWidth가 clientWidth보다 커진다.
// 가로 스크롤은 목차와 표 안에서만 허용한다.
for (const width of [375, 390, 768, 1024, 1440]) {
  for (const path of [
    '/',
    '/guide',
    '/connect',
    '/login',
    '/beta/signup',
    '/privacy',
    '/terms',
    '/oauth/consent',
  ]) {
    test(`no horizontal page overflow at ${width}px on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const widths = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
      }));
      expect(widths.scroll).toBe(widths.client);
    });
  }
}

// 옛 신청 주소는 가입 화면으로 보낸다(RPL-626). 끝 슬래시와 예전 고지 링크도 같다.
for (const path of ['/beta', '/beta/', '/beta#notice-title']) {
  test(`${path} opens the sign-up page and shows no application form`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/beta\/signup$/);
    await expect(page.getByRole('heading', { level: 1, name: '계정 만들기' })).toBeVisible();
    await expect(page.locator('form[aria-label="무료 베타 신청 양식"]')).toHaveCount(0);
  });
}

// 모바일 헤더는 한 줄이다. 2줄로 늘어나면 본문이 아래로 밀리고 헤더 항목이 겹칠 수 있다.
test('mobile header stays on one line at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const header = await page.locator('.beta-nav').boundingBox();
  expect(header).not.toBeNull();
  expect(header!.height).toBeLessThanOrEqual(64);
});

// Open Beta는 신청이 필요 없다. 가입이 꺼진 빌드에서도 준비 중만 알리고 신청을 대신 요구하지 않는다.
for (const path of ['/', '/guide', '/connect']) {
  test(`${path} never offers the old application as an entry`, async ({ page }) => {
    await page.goto(path);
    const links = page.locator('header a, main a');
    const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(hrefs).not.toContain('/beta');
    await expect(
      page.locator('header, main').getByText(/베타 신청 안내|신청 안내 보기|신청 접수/),
    ).toHaveCount(0);
  });
}
