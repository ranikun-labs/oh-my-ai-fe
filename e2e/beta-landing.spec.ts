import { expect, test } from '@playwright/test';

test('beta landing renders one h1 and the Local Harness entry', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI를 더 쉽게');
  await expect(page.getByRole('button', { name: /로그인/ })).toBeDisabled();
});

test('landing sections follow the 7-step order and 향후 방향 blocks never show availability', async ({
  page,
}) => {
  await page.goto('/');
  // 히어로(h1)를 제외한 7단계 중 h2가 있는 6개 블록의 순서를 확인한다.
  const headings = await page.locator('section > h2').allTextContents();
  expect(headings).toEqual([
    '사용 방식은 두 가지예요',
    'Private Beta는 개발자 중심이에요',
    '지금 쓸 수 있는 것과 준비 중인 것',
    'Dev AI가 돕는 일 — 지원 상태별',
    '제품 방향',
    '지금 시작하기',
  ]);
  const easy = page.getByRole('article').filter({ hasText: 'EASY START' });
  await expect(easy).toContainText('향후 방향');
  await expect(easy).not.toContainText(/사용 가능|현재 제공/);
  const direction = page.getByRole('region', { name: '제품 방향' });
  await expect(direction).not.toContainText(/사용 가능|현재 제공/);
});

// WCAG 상대 휘도 기반 대비비. 계산은 브라우저 안에서 computed color로 한다.
test('dark Private Beta band lead copy follows the apply-review-invite order', async ({ page }) => {
  await page.goto('/');
  const lead = page.locator('section[aria-labelledby="beta-title"] .beta-lead');
  await expect(lead).toContainText('신청하면 검토 후 초대 링크를 보내드려요');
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

test('feature section heading names the support status instead of implying every item is available', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Dev AI가 돕는 일 — 지원 상태별' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '실제로 할 수 있는 일 (F1~F6)' })).toHaveCount(0);
});
