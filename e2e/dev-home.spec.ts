// RPL-519: h2 홈의 모양·접근성·이동을 실제 브라우저에서 확인한다.
// 가입이 켜진 빌드(VITE_BETA_API_ORIGIN=승인 Origin)는 DEVAI_MOCK_E2E=1로 알린다. 외부 요청은 이름 해석 단계에서 막는다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const SIGNUP_READY = env?.DEVAI_MOCK_E2E === '1';

test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

const setDark = (page: Page) => page.evaluate(() => document.documentElement.classList.add('dark'));

// 보이는 글자마다 실제 배경과의 대비(WCAG 상대 휘도), 잘림, 누르는 높이, 가로 넘침을 잰다.
function measure() {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgb = (css: string) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    return Array.from(canvas.getImageData(0, 0, 1, 1).data);
  };
  const luminance = (color: number[]) => {
    const [r, g, b] = color.slice(0, 3).map((value) => {
      const x = value / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const low: string[] = [];
  const clipped: string[] = [];
  const small: string[] = [];
  const root = document.querySelector('.dev-home')!;
  const width = document.documentElement.clientWidth;
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.closest('.beta-sr-only')) continue;
    if (el.getClientRects().length === 0) continue;
    const label = (el.textContent ?? '').trim();
    const ownText = Array.from(el.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim() !== '',
    );
    if (!ownText) continue;
    const box = el.getBoundingClientRect();
    const inline = getComputedStyle(el).display === 'inline';
    if (box.left < -0.5 || box.right > width + 0.5) clipped.push(label);
    else if (!inline && el.scrollWidth > el.clientWidth + 1) clipped.push(label);
    // 누를 수 없는 버튼은 대비 기준의 예외다.
    if (el.closest(':disabled')) continue;
    let background = [0, 0, 0, 0];
    for (let up: Element | null = el; up && background[3] === 0; up = up.parentElement) {
      background = rgb(getComputedStyle(up).backgroundColor);
    }
    const a = luminance(rgb(getComputedStyle(el).color));
    const b = luminance(background);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) low.push(`${ratio.toFixed(2)} ${label}`);
  }
  for (const el of root.querySelectorAll<HTMLElement>('a, button')) {
    if (el.classList.contains('beta-sr-only') || el.getClientRects().length === 0) continue;
    const { height } = el.getBoundingClientRect();
    if (height < 43.99) small.push(`${height} ${el.textContent}`);
  }
  return { low, clipped, small, overflow: document.documentElement.scrollWidth - width };
}

for (const width of [320, 375, 390, 768, 1024, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`home fits, contrasts, and stays touchable at ${width}px (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      if (theme === 'dark') await setDark(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      expect(await page.evaluate(measure)).toEqual({
        low: [],
        clipped: [],
        small: [],
        overflow: 0,
      });
    });
  }
}

test('home still fits when the text size is doubled', async ({ page }) => {
  for (const width of [375, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const { clipped, overflow } = await page.evaluate(measure);
    expect({ clipped, overflow }, `${width}px`).toEqual({ clipped: [], overflow: 0 });
  }
});

test('keyboard reaches every home link in reading order with a visible focus ring', async ({
  page,
}) => {
  await page.goto('/');
  const expected = await page
    .locator('.dev-home a:visible, .dev-home button:visible:not(:disabled)')
    .allTextContents();
  const reached: string[] = [];
  for (const label of expected) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return { text: el.textContent ?? '', ring: style.outlineStyle, size: style.outlineWidth };
    });
    reached.push(focus.text);
    expect(focus.ring, label).toBe('solid');
    expect(parseFloat(focus.size), label).toBeGreaterThanOrEqual(2);
  }
  expect(reached).toEqual(expected);
});

test('the skip link moves to the home content', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#beta-main$/);
  await page.keyboard.press('Tab');
  await expect(page.locator('main a').first()).toBeFocused();
});

test('home has no motion to reduce', async ({ page }) => {
  await page.goto('/');
  const moving = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.dev-home, .dev-home *'))
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.animationName !== 'none' || parseFloat(style.transitionDuration) > 0;
      })
      .map((el) => el.className),
  );
  expect(moving).toEqual([]);
});

test('every home link opens a real page without a page error', async ({ page }) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith('http://127.0.0.1:')) external.push(request.url());
  });
  const common: [string, string, RegExp][] = [
    ['header', '사용 가이드', /\/guide$/],
    ['header', 'AI 연결', /\/connect$/],
    ['main', 'Claude에 연결하기', /\/connect$/],
    ['main', '말 걸기', /\/guide$/],
    ['footer', '개인정보 처리방침', /\/privacy$/],
    ['footer', '이용약관', /\/terms$/],
  ];
  const whenReady: [string, string, RegExp][] = [
    ['header', '로그인', /\/login$/],
    ['main', '무료로 시작하기', /\/beta\/signup$/],
    ['main', '가입하기', /\/beta\/signup$/],
  ];
  const whenClosed: [string, string, RegExp][] = [['main', '사용 가이드 보기', /\/guide$/]];
  const targets = [...common, ...(SIGNUP_READY ? whenReady : whenClosed)];

  await page.goto('/');
  // 건너뛰기 링크와 로고를 뺀 모든 링크가 아래 목록에 있어야 한다.
  await expect(page.locator('.dev-home a')).toHaveCount(targets.length + 2);
  for (const [area, name, url] of targets) {
    await page.goto('/');
    const link = page.locator(area).getByRole('link', { name, exact: true });
    if (area === 'header' && !(await link.isVisible())) {
      await page.getByRole('button', { name: '메뉴 열기' }).click();
    }
    await link.click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('페이지를 찾을 수 없어요')).toHaveCount(0);
    // 확인 요청이 나가기 전에 다음 화면으로 넘어가지 않게 기다린다.
    if (name === '로그인') await expect.poll(() => external.length).toBe(1);
    // 홈 전용 모양은 다른 화면에 남지 않는다.
    await expect(page.locator('.dev-home')).toHaveCount(0);
  }
  expect(errors).toEqual([]);
  // 로그인이 되는 빌드는 로그인 화면을 열 때 남은 로그인을 한 번 확인한다. 그 밖의 요청은 없다.
  expect(external).toEqual(
    SIGNUP_READY ? ['https://api.devai.ranikunlabs.com/api/v1/auth/dev-ai/session/refresh'] : [],
  );
});
