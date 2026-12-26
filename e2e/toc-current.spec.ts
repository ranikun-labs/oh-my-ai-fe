import { expect, test, type Page } from '@playwright/test';

// 긴 안내 화면(/connect, /guide)의 목차 강조를 실제 Chromium 데스크톱 너비에서 시험한다.
// 목차 항목을 누르면 그 항목이 바로 현재 항목이 되고, 스크롤하면 기준선을 지난 마지막 절이 현재 항목이 된다.

const PAGES = [
  {
    path: '/connect',
    nav: '연결 안내 목차',
    items: [
      { id: 'add', label: '1단계 Claude에 등록' },
      { id: 'allow', label: '2단계 로그인하고 허용' },
      { id: 'ask', label: '3단계 첫 질문 보내기' },
      { id: 'trouble', label: '연결이 안 될 때' },
      { id: 'availability', label: '지원하는 AI' },
      { id: 'disconnect', label: '연결 해제' },
    ],
  },
  {
    path: '/guide',
    nav: '가이드 목차',
    items: [
      { id: 'start', label: '시작하기' },
      { id: 'general', label: '일반 사용자' },
      { id: 'developer', label: '개발자' },
      { id: 'features', label: '기능별 설명·요청 예시' },
      { id: 'connect-ai', label: 'AI별 연결' },
      { id: 'support', label: '지원 범위·오류 해결' },
      { id: 'privacy', label: '개인정보·고객 지원' },
    ],
  },
] as const;

// 데스크톱 한 곳(1440px)에서만 본다. 모바일 프로젝트는 접는 목차라 따로 시험한다.
test.use({ viewport: { width: 1440, height: 900 } });
test.beforeEach(async ({ browserName }, testInfo) => {
  test.skip(
    browserName !== 'chromium' || testInfo.project.name !== 'desktop-1024',
    '1440px 데스크톱 Chromium에서만 본다',
  );
});

function tocLinks(page: Page, nav: string) {
  return page.getByRole('navigation', { name: nav }).getByRole('link');
}

async function currentLabels(page: Page, nav: string) {
  return tocLinks(page, nav).evaluateAll((links) =>
    links.filter((a) => a.getAttribute('aria-current') !== null).map((a) => a.textContent),
  );
}

// 사람이 스크롤한 것처럼 마우스 휠을 쓴다(사용자 입력만 강조 고정을 푼다).
async function userScrollTo(page: Page, step: () => Promise<void>) {
  await page.mouse.move(720, 450);
  await step();
}

for (const screen of PAGES) {
  test.describe(screen.path, () => {
    for (const [index, item] of screen.items.entries()) {
      test(`clicking "${item.label}" makes it the current item and keeps it`, async ({ page }) => {
        await page.goto(screen.path);
        await tocLinks(page, screen.nav).nth(index).click();
        await expect(tocLinks(page, screen.nav).nth(index)).toHaveAttribute(
          'aria-current',
          'location',
        );
        // 누른 뒤 스크롤 이벤트가 이어져도 앞 항목으로 되돌아가지 않는다.
        await page.waitForTimeout(700);
        expect(await currentLabels(page, screen.nav)).toEqual([item.label]);
      });
    }

    test('opening the address with a hash marks that item at once', async ({ page }) => {
      const target = screen.items[screen.items.length - 1];
      await page.goto(`${screen.path}#${target.id}`);
      await page.waitForTimeout(700);
      expect(await currentLabels(page, screen.nav)).toEqual([target.label]);
    });

    test('after a user scroll the item at the reading line is current, and the last item at the end', async ({
      page,
    }) => {
      await page.goto(screen.path);
      // 문서 맨 끝까지 사용자 휠로 내린다.
      await userScrollTo(page, async () => {
        for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 800);
      });
      await page.waitForTimeout(400);
      const last = screen.items[screen.items.length - 1];
      expect(await currentLabels(page, screen.nav)).toEqual([last.label]);
    });

    test('a click then a user scroll returns to the reading-line rule', async ({ page }) => {
      await page.goto(screen.path);
      await tocLinks(page, screen.nav).nth(0).click();
      await page.waitForTimeout(500);
      await userScrollTo(page, async () => {
        for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 800);
      });
      await page.waitForTimeout(400);
      const last = screen.items[screen.items.length - 1];
      expect(await currentLabels(page, screen.nav)).toEqual([last.label]);
    });
  });
}

for (const screen of PAGES) {
  test.describe(`${screen.path} review fixes`, () => {
    test('a malformed hash neither blanks the page nor throws', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${screen.path}#%E0%`);
      await expect(page.locator('h1')).toBeVisible();
      await page.waitForTimeout(400);
      expect(errors).toEqual([]);
      expect(await currentLabels(page, screen.nav)).toEqual([screen.items[0].label]);
    });

    test('going back after a pinned click follows the restored scroll position', async ({
      page,
    }) => {
      await page.goto(screen.path);
      await userScrollTo(page, async () => {
        for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 800);
      });
      await page.waitForTimeout(400);
      const last = screen.items[screen.items.length - 1];
      expect(await currentLabels(page, screen.nav)).toEqual([last.label]);
      // 가운데 항목을 누르면 주소에 #id가 붙고 고정된다.
      const middle = screen.items[Math.floor(screen.items.length / 2)];
      await tocLinks(page, screen.nav)
        .nth(Math.floor(screen.items.length / 2))
        .click();
      await page.waitForTimeout(500);
      expect(await currentLabels(page, screen.nav)).toEqual([middle.label]);
      // 뒤로 가면 주소의 #id가 사라지고 브라우저가 스크롤 위치를 되돌린다. 강조는 그 위치를 따라야 한다.
      await page.goBack();
      await page.waitForTimeout(600);
      expect(await currentLabels(page, screen.nav)).toEqual([last.label]);
    });
  });
}

test.describe('/connect same-item re-press', () => {
  test('pressing the current #allow item again by click or Enter keeps it current', async ({
    page,
  }) => {
    const screen = PAGES[0];
    const allow = screen.items[1];
    await page.goto(`${screen.path}#${allow.id}`);
    await page.waitForTimeout(500);
    expect(await currentLabels(page, screen.nav)).toEqual([allow.label]);
    const link = tocLinks(page, screen.nav).nth(1);

    // 스크롤해 다른 절을 기준선에 둔 뒤, 이미 열린 #allow를 마우스로 다시 누른다.
    await userScrollTo(page, async () => {
      for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 800);
    });
    await page.waitForTimeout(400);
    await link.click();
    await page.waitForTimeout(600);
    expect(await currentLabels(page, screen.nav)).toEqual([allow.label]);

    // 같은 상황에서 키보드 Enter로 다시 누른다.
    await userScrollTo(page, async () => {
      for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, 800);
    });
    await page.waitForTimeout(400);
    await link.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    expect(await currentLabels(page, screen.nav)).toEqual([allow.label]);
  });
});

test('the copy button shows a visible keyboard focus ring on /guide', async ({ page }) => {
  await page.goto('/guide');
  const copy = page.locator('.look-copy').first();
  await copy.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(copy).toBeFocused();
  const ring = await copy.evaluate((el) => ({
    focusVisible: el.matches(':focus-visible'),
    outlineStyle: getComputedStyle(el).outlineStyle,
    outlineWidth: parseFloat(getComputedStyle(el).outlineWidth),
  }));
  expect(ring.focusVisible).toBe(true);
  expect(ring.outlineStyle).not.toBe('none');
  expect(ring.outlineWidth).toBeGreaterThan(0);
});
