import { expect, test } from '@playwright/test';

test('Dev AI home renders one h1 and the approved hero title', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'AI와 일하는 방법을, 더 명확하게.',
  );
  await expect(page.getByRole('button', { name: /로그인/ })).toBeDisabled();
});

test('home sections follow the approved order and V0.1 features are never shown as available', async ({
  page,
}) => {
  await page.goto('/');
  const sectionIds = await page
    .locator('main > section')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-labelledby')));
  expect(sectionIds).toEqual([
    'hero-title',
    'examples-title',
    'entry-title',
    'features-title',
    'how-title',
    'beta-title',
    'support-title',
  ]);
  await expect(page.locator('.beta-feature-grid > li')).toHaveCount(4);
  await expect(page.locator('body')).not.toContainText(/사용 가능|현재 제공/);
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

test('home states that the connected AI performs the actual work', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main')).toContainText('실제 작업은 연결한 AI가 수행한다');
});

// WCAG 상대 휘도 기반 대비비. 계산은 브라우저 안에서 computed color로 한다.
test('dark Private Beta band lead copy follows the apply-review-invite order', async ({ page }) => {
  await page.goto('/');
  const lead = page.locator('section[aria-labelledby="beta-title"] .beta-lead');
  await expect(lead).toContainText(
    '신청 접수가 열리면, 검토해 승인된 분께 초대 링크를 보내드려요.',
  );
  await expect(lead).not.toContainText('초대받은 개발자만 신청할 수 있어요');
});

test('dark Private Beta band lead text meets 4.5:1 against the band background', async ({
  page,
}) => {
  await page.goto('/');
  const ratio = await page.evaluate(
    ({ textSel, bgSel }) => {
      const parse = (css: string): [number, number, number] => {
        const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) throw new Error(`unparseable color: ${css}`);
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const c = [r, g, b].map((v) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      };
      const text = document.querySelector(textSel);
      const bg = document.querySelector(bgSel);
      if (!text || !bg) throw new Error('missing elements');
      const fg = lum(parse(getComputedStyle(text).color));
      const back = lum(parse(getComputedStyle(bg).backgroundColor));
      const [hi, lo] = fg > back ? [fg, back] : [back, fg];
      return (hi + 0.05) / (lo + 0.05);
    },
    {
      textSel: 'section[aria-labelledby="beta-title"] .beta-lead',
      bgSel: 'section[aria-labelledby="beta-title"]',
    },
  );
  expect(ratio).toBeGreaterThanOrEqual(4.5);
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
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dev AI 사용 가이드');
  const response = await page.reload();
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dev AI 사용 가이드');
});
