import { expect, test } from '@playwright/test';

test('beta landing renders one h1 and the Local Harness entry', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI를 더 쉽게');
  await expect(page.getByRole('button', { name: /로그인/ })).toBeDisabled();
});

test('landing sections follow the approved 6-block order and V0.1 blocks are never shown as available', async ({
  page,
}) => {
  await page.goto('/');
  // h1(히어로)을 제외하고 h2가 있는 블록과 하단 footer의 순서를 확인한다.
  const headings = await page.locator('section > h2').allTextContents();
  expect(headings).toEqual([
    '지금 사용할 수 있는 것과 준비 중인 것',
    '반복 설명은 줄이고, 작업에 집중하세요',
    '더 쉽게 시작하고, 더 깊게 활용하도록',
    'Private Beta는 개발자 중심이에요',
  ]);
  await expect(page.locator('section[aria-label="랜딩 하단 안내"]')).toHaveCount(1);
  const easy = page.getByRole('article').filter({ hasText: 'EASY START' });
  await expect(easy).toContainText('V0.1 이후');
  await expect(easy).not.toContainText(/사용 가능|현재 제공/);
  const deep = page.getByRole('article').filter({ hasText: 'DEEP WORK' });
  await expect(deep).toContainText('V0.1 이후');
  await expect(deep).not.toContainText(/사용 가능|현재 제공/);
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

test('landing does not show the internal F1~F6 status table', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/\bF[1-6]\b/)).toHaveCount(0);
});
