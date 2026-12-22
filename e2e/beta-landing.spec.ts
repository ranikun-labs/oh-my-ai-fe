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
  await expect(page.locator('.beta-feature-grid > li')).toHaveCount(3);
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
test('dark Open Beta band lead copy follows the open sign-up order without approval', async ({
  page,
}) => {
  await page.goto('/');
  const lead = page.locator('section[aria-labelledby="beta-title"] .beta-lead');
  await expect(lead).toContainText(
    '신청 없이 가입하고, 이메일 인증을 마친 뒤 로그인해 Claude에 연결해요.',
  );
  await expect(lead).not.toContainText('운영자');
  await expect(lead).not.toContainText('초대받은 개발자만 신청할 수 있어요');
});

test('dark Open Beta band lead text meets 4.5:1 against the band background', async ({ page }) => {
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
    '/beta',
    '/connect',
    '/login',
    '/beta/signup',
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

// 신청 입력값은 URL에 실리지 않는다. 현재 신청은 접수 준비 중이라 입력이 비활성이고, 쿼리가 생기지 않아야 한다.
test('apply page keeps the URL free of query parameters and shows no form while closed', async ({
  page,
}) => {
  await page.goto('/beta');
  await expect(page.getByRole('heading', { level: 1, name: '무료 베타 신청' })).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await expect(page.locator('form[aria-label="무료 베타 신청 양식"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '개인정보 안내 보기' })).toHaveAttribute(
    'href',
    '#notice-title',
  );
  expect(new URL(page.url()).search).toBe('');
});

// 모바일 헤더는 한 줄이다. 2줄로 늘어나면 본문이 아래로 밀리고 헤더 항목이 겹칠 수 있다.
test('mobile header stays on one line at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const header = await page.locator('.beta-nav').boundingBox();
  expect(header).not.toBeNull();
  expect(header!.height).toBeLessThanOrEqual(64);
});

// 주소로 해시를 직접 열면 고지 제목이 화면 안에 들어오고 제목에 포커스가 간다.
test('direct load of /beta#notice-title brings the notice heading into view and focuses it', async ({
  page,
}) => {
  await page.goto('/beta#notice-title');
  const heading = page.locator('#notice-title');
  await expect(heading).toBeFocused();
  const box = await heading.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  // 맨 위 정렬 뒤 서브픽셀 반올림으로 -1px 안쪽까지 내려갈 수 있어 1px 여유를 둔다.
  expect(box!.y).toBeGreaterThanOrEqual(-1);
  expect(box!.y).toBeLessThan(viewport!.height);
});

// Workers는 /beta를 /beta/로 바꿔 보내므로 끝 슬래시 경로도 전문 고지와 해시 포커스가 맞아야 한다.
test('/beta/ with a trailing slash shows the full notice, and its hash target takes focus', async ({
  page,
}) => {
  await page.goto('/beta/');
  await expect(page.getByRole('contentinfo').getByText('수집 항목')).toBeVisible();
  await page.goto('/beta/#notice-title');
  await expect(page.locator('#notice-title')).toBeFocused();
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
