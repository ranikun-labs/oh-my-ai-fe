// RPL-655: 브라우저 기본 글자 크기를 키우면(200%) 화면 글자도 같이 커지고, 탭 제목은 화면마다 다르며, 홈 왼쪽 선이 큰 제목과 맞는지 확인한다.
// 글자 크기 200%는 html 글자 크기를 32px로 바꿔 계산값을 16px 때와 비교한다. 모든 API는 없고 공개 화면만 본다.
import { expect, test, type Page } from '@playwright/test';

const SCALED_PAGES = ['/privacy', '/terms', '/guide', '/connect', '/beta/signup', '/login'];

// 화면에 글자를 직접 가진 요소의 글자 크기를 기본(16px)과 200%(32px)에서 잰다. 200%에서 두 배가 안 되는 요소 목록을 돌려준다.
async function unscaledText(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '16px';
  });
  const base = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter(
        (el) =>
          !el.closest('.beta-sr-only, [hidden]') &&
          Array.from(el.childNodes).some(
            (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '',
          ),
      )
      .map((el) => parseFloat(getComputedStyle(el).fontSize)),
  );
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '32px';
  });
  const large = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter(
        (el) =>
          !el.closest('.beta-sr-only, [hidden]') &&
          Array.from(el.childNodes).some(
            (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim() !== '',
          ),
      )
      .map((el) => ({
        label: (el.textContent ?? '').trim().slice(0, 30),
        size: parseFloat(getComputedStyle(el).fontSize),
      })),
  );
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '';
  });
  expect(large.length).toBe(base.length);
  return large
    .filter((item, i) => item.size < base[i] * 1.9)
    .map((item) => item.label || '(이름 없음)');
}

for (const path of SCALED_PAGES) {
  test(`글자 크기 200%에서 ${path} 글자가 실제로 커진다`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(await unscaledText(page), path).toEqual([]);
  });
}

test('공개 화면마다 탭 제목이 다르다', async ({ page }) => {
  const titles: Record<string, string> = {
    '/connect': 'Claude 연결 · Dev AI',
    '/guide': '사용 가이드 · Dev AI',
    '/login': '로그인 · Dev AI',
    '/beta/signup': '가입 · Dev AI',
    '/beta/verify-email': '이메일 인증 · Dev AI',
    '/password-reset': '비밀번호 재설정 · Dev AI',
    '/privacy': '개인정보 처리방침 · Dev AI',
    '/terms': '이용약관 · Dev AI',
  };
  for (const [path, title] of Object.entries(titles)) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(title);
  }
  // 운영처럼 끝 슬래시 주소로 열어도 같은 제목이다.
  for (const path of ['/connect/', '/guide/', '/login/']) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(titles[path.slice(0, -1)]!);
  }
  // 목록에 없는 주소는 기본 제목으로 돌아간다.
  await page.goto('/no-such-page');
  await expect(page).toHaveTitle('Dev AI | 무료 Open Beta');
});

test.describe('1440 폭에서 글자 크기를 키운 홈', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('글자 크기 150%·200%에서도 소제목·버튼이 큰 제목과 같은 왼쪽 선에 있다', async ({
    page,
  }) => {
    await page.goto('/');
    for (const size of ['24px', '32px']) {
      await page.evaluate((value) => {
        document.documentElement.style.fontSize = value;
      }, size);
      const lefts = await page.evaluate(() =>
        ['.home-title', '.home-sub', '.home-desc', '.home-cta', '.home-bubble-3'].map((selector) =>
          Math.round(document.querySelector(selector)!.getBoundingClientRect().left),
        ),
      );
      expect(new Set(lefts).size, `${size} ${lefts.join(',')}`).toBe(1);
    }
  });
});

test.describe('768 폭 홈 (기본 글자 크기)', () => {
  test.use({ viewport: { width: 768, height: 900 } });

  test('예시 상자 제목과 큰 제목이 같은 왼쪽 선에 있다', async ({ page }) => {
    await page.goto('/');
    const lefts = await page.evaluate(() =>
      ['.home-bubbles-label', '.home-title'].map((selector) =>
        Math.round(document.querySelector(selector)!.getBoundingClientRect().left),
      ),
    );
    expect(lefts[0], lefts.join(',')).toBe(lefts[1]);
  });
});
