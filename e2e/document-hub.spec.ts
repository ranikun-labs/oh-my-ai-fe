// RPL-633: 문서 허브 화면. 데이터는 모두 가짜라 실제 서버 검증이 아니다.
// 켠 시험은 pnpm build:e2e-mock-hub 결과에서 DEVAI_DOCUMENT_HUB_E2E=1일 때만 돈다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const HUB_ON = env?.DEVAI_DOCUMENT_HUB_E2E === '1';

// 시험 서버의 언어 환경이 비어 있으면 Chromium이 한글 파일 이름을 download로 바꾼다.
test.use({ launchOptions: { env: { ...env, LC_ALL: 'C.UTF-8' } as Record<string, string> } });

// 로그인 응답만 흉내 낸다. 문서 허브 데이터는 빌드 안의 가짜 구현이다.
async function login(page: Page) {
  await page.route('https://api.devai.ranikunlabs.com/**', (route) =>
    route.request().url().endsWith('/session/login')
      ? route.fulfill({
          contentType: 'application/json',
          body: '{"accessToken":"synthetic-access"}',
        })
      : route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/login');
  await page.getByLabel('이메일', { exact: true }).fill('synthetic01');
  await page.getByLabel('비밀번호', { exact: true }).fill('synthetic-pw-123');
  // 로그인 단추가 '준비 중'이면 API 주소(VITE_BETA_API_ORIGIN) 없이 만든 빌드다. 기다리다 시간 초과로 실패하지 않게 바로 알린다.
  // 제출 단추만 고른다. 같은 이름의 다른 단추(예: 소셜 로그인)와 섞이지 않게 한다.
  const submit = page.locator('button[type="submit"]').filter({ hasText: /^로그인( 준비 중)?$/ });
  await expect(submit).toBeVisible();
  if ((await submit.textContent())?.includes('준비 중')) {
    throw new Error(
      '로그인 준비 중: VITE_BETA_API_ORIGIN을 넣어 빌드하세요. README의 문서 허브 e2e 명령을 그대로 쓰면 됩니다.',
    );
  }
  await submit.click();
  await expect(page.locator('main')).toContainText('로그인했어요');
}

test('꺼진 빌드에는 문서 허브 메뉴도 주소도 없다', async ({ page }) => {
  test.skip(HUB_ON, '꺼진 빌드에서만 돈다.');
  for (const path of ['/', '/connect', '/login']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href^="/documents"]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('문서 허브');
  }
  await page.goto('/documents');
  await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible();
});

test.describe('켠 시험용 빌드', () => {
  test.skip(!HUB_ON, '문서 허브를 켠 시험용 빌드에서만 돈다.');

  test('메뉴로 들어가 글을 쓰고 고치고 옮기고 지운다', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await login(page);
    await page.getByRole('link', { name: '문서 허브', exact: true }).click();
    await page.getByRole('link', { name: '새 문서' }).click();
    await page.getByLabel('제목', { exact: true }).fill('시험 글');
    await page.getByLabel('내용').fill('# 큰 제목\n\n<img src=x onerror=alert(1)>');
    await page.getByRole('button', { name: '저장하기' }).click();
    await page.getByRole('button', { name: '확인하고 저장하기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '시험 글' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '큰 제목' })).toBeVisible();
    await expect(page.locator('main img')).toHaveCount(0);

    await page.getByRole('link', { name: '수정', exact: true }).click();
    await page.getByLabel('제목', { exact: true }).fill('고친 글');
    await page.getByRole('button', { name: '저장하기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '고친 글' })).toBeVisible();

    const menu = page.getByRole('button', { name: '관리', exact: true });
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await menu.click();
    await page.getByRole('button', { name: '이동', exact: true }).click();
    await page.getByLabel('여행').check();
    await page.getByRole('button', { name: '옮기기' }).click();
    await expect(page.getByText('문서를 옮겼어요.')).toBeVisible();

    const remove = page.getByRole('button', { name: '삭제', exact: true });
    await menu.click();
    await remove.click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(menu).toBeFocused();
    await menu.click();
    await remove.click();
    await page.getByRole('button', { name: '삭제하기' }).click();
    await expect(page.getByText('문서를 삭제했어요.')).toBeVisible();
    await expect(page.getByRole('link', { name: /고친 글/ })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('로그인 전에는 메뉴가 없고, 주소로 오면 로그인을 안내한다', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('a[href="/documents"]')).toHaveCount(0);
    await page.goto('/documents');
    await expect(page.getByRole('heading', { name: '로그인하면 볼 수 있어요' })).toBeVisible();
    await expect(page.locator('main').getByRole('link', { name: '로그인하기' })).toBeVisible();
  });

  test('쓰던 글이 있으면 뒤로·앞으로 가기와 메뉴에서 한 번 더 묻는다', async ({ page }) => {
    const text = page.getByLabel('내용');
    const ask = page.getByRole('dialog', { name: '쓰던 글을 버리고 나갈까요?' });
    const stay = page.getByRole('button', { name: '계속 쓰기' });
    await page.goto('/documents?mock=normal');
    // 앞으로 갈 자리를 남겨 두고 새 문서로 돌아온다.
    await page.getByRole('link', { name: '새 문서' }).click();
    await expect(text).toBeVisible();
    await page.getByRole('navigation').getByRole('link', { name: '사용 가이드' }).click();
    await expect(page).toHaveURL(/\/guide$/);
    await page.goBack();
    await text.fill('쓰던 글');

    for (const move of [
      () => page.evaluate(() => window.history.back()),
      () => page.evaluate(() => window.history.forward()),
      () => page.getByRole('navigation').getByRole('link', { name: 'AI 연결' }).click(),
    ]) {
      await move();
      await expect(ask).toBeVisible();
      await expect(page).toHaveURL(/\/documents\/new$/);
      await stay.click();
      await expect(ask).toHaveCount(0);
      await expect(text).toHaveValue('쓰던 글');
    }

    await page.evaluate(() => window.history.back());
    await page.getByRole('button', { name: '버리고 나가기' }).click();
    await expect(page).toHaveURL(/\/documents\?mock=normal$/);
    await expect(page.getByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
  });

  test('저장한 뒤에는 묻지 않고, 원문을 파일로 내려받는다', async ({ page }) => {
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: '새 문서' }).click();
    await page.getByLabel('제목', { exact: true }).fill('a/b: 원문');
    await page.getByLabel('내용').fill('# 그대로\n<b>글자</b>');
    await page.getByRole('button', { name: '저장하기' }).click();
    await page.getByRole('button', { name: '확인하고 저장하기' }).click();
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: '관리', exact: true }).click();
    await page.getByRole('button', { name: '파일로 내려받기' }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('a b 원문.md');
    const chunks: Buffer[] = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString('utf8')).toBe('# 그대로\n<b>글자</b>');
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('표는 표 안에서만 옆으로 넘어가고, 미리보기는 쓰던 글을 남긴다', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).hostname !== '127.0.0.1') outside.push(request.url());
    });
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: /전기 요금/ }).click();
    const table = page.getByRole('region', { name: '표' });
    await expect(table).toBeVisible();
    const pageOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await pageOverflow()).toBeLessThanOrEqual(0);
    if ((page.viewportSize()?.width ?? 0) < 400)
      expect(await table.evaluate((box) => box.scrollWidth - box.clientWidth)).toBeGreaterThan(0);

    await page.getByRole('link', { name: '수정', exact: true }).click();
    const text = page.getByLabel('내용');
    await text.fill('![그림](https://example.com/a.png)\n\n<img src="https://example.com/b.png">');
    await page.getByRole('button', { name: '미리보기' }).click();
    await expect(page.getByText('(그림: 그림, https://example.com/a.png)')).toBeVisible();
    await expect(text).toBeHidden();
    await page.getByRole('button', { name: '쓰기', exact: true }).click();
    await expect(text).toHaveValue(/a\.png/);
    expect(await pageOverflow()).toBeLessThanOrEqual(0);
    expect(outside).toEqual([]);
  });

  test('어떤 상태에서도 가로로 넘치지 않는다', async ({ page }) => {
    for (const state of ['normal', 'empty', 'full', 'offline', 'signed-out', 'forbidden']) {
      await page.goto(`/documents?mock=${state}`);
      await expect(
        page.getByRole('heading', { level: 2 }).or(page.locator('.dh-list')).first(),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    }
  });

  // 아래 시험은 폭을 스스로 바꾸므로 한 프로젝트에서만 돈다.
  const oneProject = (name: string) =>
    test.skip(name !== 'desktop-1024', '폭을 직접 바꾸는 시험이라 한 번만 돈다.');
  const overflow = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const boxOf = async (page: Page, selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`${selector} is not visible`);
    return box;
  };

  test('폭에 따라 한 칸, 두 칸, 세 칸으로 보이고 넘치지 않는다', async ({ page }, info) => {
    oneProject(info.project.name);
    for (const [width, columns] of [
      [320, 1],
      [390, 1],
      [820, 1],
      [899, 1],
      [900, 2],
      [1199, 2],
      [1200, 3],
      [1280, 3],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/documents?mock=normal');
      const list = page.getByRole('region', { name: '문서 목록' });
      const nav = page.getByRole('navigation', { name: '문서 카테고리' });
      const picker = page.getByRole('button', { name: /카테고리 고르기/ });
      await expect(list.getByRole('link', { name: /이사 전에/ })).toBeVisible();
      await expect(picker).toHaveCount(columns < 3 ? 1 : 0);
      await expect(nav).toHaveCount(columns < 3 ? 0 : 1);
      await expect(page.getByRole('button', { name: '카테고리 관리' })).toBeVisible();
      await expect(page.getByText('42% 사용 중')).toBeVisible();
      await expect(page.locator('.dh-lead')).toHaveCount(columns === 1 ? 1 : 0);
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      await page.getByRole('link', { name: /전기 요금/ }).click();
      const title = page.getByRole('heading', { level: 1, name: /전기 요금/ });
      await expect(title).toBeFocused();
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(list).toBeVisible({ visible: columns > 1 });
      if (columns > 1) {
        await expect(page.locator('.dh-list [aria-current="page"]')).toContainText('전기 요금');
        const left = await boxOf(page, '.dh-main');
        const right = await boxOf(page, '.dh-detail');
        expect(left.width).toBe(columns === 3 ? 304 : 288);
        expect(left.x + left.width).toBeLessThanOrEqual(right.x);
        if (columns === 3) {
          const side = await boxOf(page, '.dh-side');
          expect(side.x + side.width).toBeLessThanOrEqual(left.x);
        }
      }
      expect((await boxOf(page, '.dh-body')).width).toBeLessThanOrEqual(672);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.getByRole('link', { name: '수정', exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: '문서 수정' })).toBeFocused();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
  });

  test('한 칸에서 뒤로 가면 카테고리, 찾기 말, 스크롤 위치가 남는다', async ({ page }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 390, height: 360 });
    await page.goto('/documents?mock=normal');
    const top = () => page.evaluate(() => document.documentElement.scrollTop);
    const old = page.getByRole('link', { name: /이사 전에 확인할 것/ });
    await expect(page.locator('.dh-excerpt')).toBeVisible();
    await old.scrollIntoViewIfNeeded();
    await expect.poll(top).toBeGreaterThan(100);
    const kept = await top();
    await old.click();
    await expect(page.getByRole('heading', { level: 1, name: /이사 전에/ })).toBeVisible();
    expect(await top()).toBe(0);
    await page.goBack();
    await expect(old).toBeFocused();
    await expect.poll(top).toBe(kept);
    await old.click();
    await page.getByRole('link', { name: '← 문서 목록' }).click();
    await expect.poll(top).toBe(kept);

    await page.getByRole('button', { name: /카테고리 고르기/ }).click();
    await page
      .getByRole('dialog', { name: '카테고리 고르기' })
      .getByRole('button', { name: '업무 2' })
      .click();
    await page.getByLabel('제목으로 찾기').fill('회의');
    await expect(page.getByLabel('제목으로 찾기')).toHaveValue('회의');
    await expect(page.locator('.dh-list li')).toHaveCount(1);
    await expect(page).not.toHaveURL(/q=/);
    await page.getByRole('link', { name: /주간 회의/ }).click();
    await page.getByRole('link', { name: '수정', exact: true }).click();
    await expect(page.getByLabel('내용')).toBeVisible();
    await page.goBack();
    await page.goBack();
    await expect(page.getByLabel('제목으로 찾기')).toHaveValue('회의');
    await expect(page.getByRole('button', { name: /카테고리 고르기/ })).toContainText('업무 2');
    await expect(page.locator('.dh-list li')).toHaveCount(1);
  });

  test('PC에서 고르면 오른쪽만 바뀌고, 앞뒤 이동과 주소로 바로 열기가 된다', async ({
    page,
  }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/documents?mock=normal');
    const title = page.getByRole('heading', { level: 1 });
    const search = page.getByLabel('제목으로 찾기');
    // 첫 글이 저절로 보이지만 주소, 방문 기록, 초점은 그대로다.
    await expect(page.locator('#dh-doc-title')).toHaveText('1월 고객 설문 정리');
    await expect(title).toHaveText('문서 허브');
    await expect(page).toHaveURL(/\/documents\?mock=normal$/);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    const visits = await page.evaluate(() => window.history.length);
    // 찾기 칸이 새로 만들어지지 않는지 표시를 남겨 확인한다.
    await search.evaluate((box) => box.setAttribute('data-same', 'yes'));
    await page.getByRole('link', { name: /전기 요금/ }).click();
    await expect(title).toHaveText(/전기 요금/);
    expect(await page.evaluate(() => window.history.length)).toBe(visits + 1);
    const address = new URL(page.url()).pathname;
    await page.getByRole('link', { name: /제주 3박/ }).click();
    await expect(title).toHaveText(/제주 3박/);
    await page.goBack();
    await expect(title).toHaveText(/전기 요금/);
    await page.goForward();
    await expect(title).toHaveText(/제주 3박/);
    await expect(search).toHaveAttribute('data-same', 'yes');
    // 읽는 동안 찾아도 읽던 글은 그대로다.
    await search.fill('회의');
    await expect(page.locator('.dh-list li')).toHaveCount(1);
    await expect(title).toHaveText(/제주 3박/);
    // 카테고리를 고르면 그 목록으로 가고, 뒤로 가면 읽던 글이다.
    await search.fill('');
    await expect(search).toHaveValue('');
    await expect.poll(() => page.locator('.dh-list li').count()).toBeGreaterThan(1);
    await page.getByRole('link', { name: /^공부/ }).click();
    await expect(page.locator('.dh-list li')).toHaveCount(2);
    await expect(page.locator('#dh-doc-title')).toHaveText(/영어 이메일/);
    await page.goBack();
    await expect(title).toHaveText(/제주 3박/);

    await page.goto(`${address}?mock=normal`);
    await expect(title).toHaveText(/전기 요금/);
    await expect(page.locator('.dh-list [aria-current="page"]')).toContainText('전기 요금');
  });

  test('쓰는 동안 폭과 찾기를 바꿔도 글과 커서가 남고, 떠나는 일은 모두 묻는다', async ({
    page,
  }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: '새 문서' }).click();
    await expect(page.getByLabel('제목', { exact: true })).toBeFocused();
    const text = page.getByLabel('내용');
    const ask = page.getByRole('dialog', { name: '쓰던 글을 버리고 나갈까요?' });
    await text.fill('쓰던 글이에요');
    await text.evaluate((box: HTMLTextAreaElement) => box.setSelectionRange(3, 3));
    for (const width of [1000, 820, 390, 320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(text).toBeFocused();
      await expect(text).toBeVisible();
      await expect(text).toHaveValue('쓰던 글이에요');
      expect(await text.evaluate((box: HTMLTextAreaElement) => box.selectionStart)).toBe(3);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }

    await page.getByLabel('제목으로 찾기').fill('회의');
    await expect(page.locator('.dh-list li')).toHaveCount(1);
    await expect(page.getByLabel('제목으로 찾기')).toHaveValue('회의');
    await expect(ask).toHaveCount(0);

    // 찾기 말이 있어도 떠나는 길마다 한 번만 묻고 제자리에 남는다.
    const stays = async (move: () => Promise<unknown>) => {
      await move();
      await expect(ask).toBeVisible();
      const stay = page.getByRole('button', { name: '계속 쓰기' });
      await expect(stay).toBeFocused();
      await stay.click();
      await expect(ask).toHaveCount(0);
      await expect(page).toHaveURL(/\/documents\/new(\?|$)/);
      await expect(text).toHaveValue('쓰던 글이에요');
    };
    await stays(() => page.evaluate(() => window.history.back()));
    await stays(() => page.getByRole('link', { name: /주간 회의/ }).click());
    await stays(() => page.getByRole('link', { name: /^업무/ }).click());
    await page.setViewportSize({ width: 1000, height: 800 });
    await stays(async () => {
      await page.getByRole('button', { name: /카테고리 고르기/ }).click();
      await page
        .getByRole('dialog', { name: '카테고리 고르기' })
        .getByRole('button', { name: /^업무/ })
        .click();
    });
    await page.getByRole('link', { name: /주간 회의/ }).click();
    await page.getByRole('button', { name: '버리고 나가기' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /주간 회의/ })).toBeVisible();
    await expect(page.getByLabel('제목으로 찾기')).toHaveValue('회의');
  });

  test('누르는 크기는 가로와 세로 모두 44px 이상이다', async ({ page }, info) => {
    oneProject(info.project.name);
    const small = () =>
      page
        .locator('main :is(a, button, select, input, textarea):visible:not(.dh-body *, .dh-jump)')
        .evaluateAll((nodes) =>
          nodes
            .map((node) => ({ box: node.getBoundingClientRect(), name: node.textContent }))
            .filter(({ box }) => box.width < 43.99 || box.height < 43.99)
            .map(({ box, name }) => `${name} ${box.width}x${box.height}`),
        );
    for (const width of [320, 900, 1200]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/documents?mock=normal');
      await expect(page.getByRole('link', { name: /이사 전에/ })).toBeVisible();
      expect(await small()).toEqual([]);
      await page.getByRole('link', { name: /전기 요금/ }).click();
      await page.getByRole('button', { name: '관리', exact: true }).click();
      expect(await small()).toEqual([]);
      await page.getByRole('link', { name: '수정', exact: true }).click();
      await expect(page.getByLabel('내용')).toBeVisible();
      expect(await small()).toEqual([]);
    }
  });

  test('쓰는 동안 취소와 저장이 늘 위에 보이고, 표는 잘릴 때만 안내한다', async ({
    page,
  }, info) => {
    oneProject(info.project.name);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/documents?mock=normal');
      await page.getByRole('link', { name: /전기 요금/ }).click();
      const cue = page.getByText('옆으로 밀면 나머지 칸이 보여요.');
      const table = page.getByRole('region', { name: '표' });
      await expect(table).toBeVisible();
      await expect(cue).toHaveCount(width < 900 ? 1 : 0);
      if (width < 900) {
        await expect(page.locator('.dh-table')).toHaveAttribute('data-edge', 'more');
        await table.evaluate((box) => box.scrollTo(box.scrollWidth, 0));
        await expect(page.locator('.dh-table')).toHaveAttribute('data-edge', 'end');
      }
      await page.getByRole('link', { name: '수정', exact: true }).click();
      const text = page.getByLabel('내용');
      await text.fill('줄\n'.repeat(80));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
      const bar = await boxOf(page, '.dh-bar');
      expect(bar.y).toBeGreaterThanOrEqual(-1);
      for (const name of ['취소', '저장하기'])
        await expect(page.getByRole('button', { name, exact: true })).toBeInViewport();
      // 테두리가 없어도 초점은 보인다.
      await text.focus();
      await expect(text).toHaveCSS('outline-style', 'solid');
      await page.getByLabel('제목', { exact: true }).focus();
      expect(
        await page
          .getByLabel('제목', { exact: true })
          .evaluate((box) => getComputedStyle(box).boxShadow),
      ).not.toBe('none');
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('button', { name: '취소', exact: true }).click();
      await page.getByRole('button', { name: '버리고 나가기' }).click();
    }
  });

  test('PC에서 목록이 비면 안내는 목록 칸에만 보이고, 연 글은 그대로다', async ({ page }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/documents?mock=normal');
    const title = page.locator('#dh-doc-title');
    await expect(title).toBeVisible();
    await page.getByLabel('제목으로 찾기').fill('없는 글');
    await expect(page.locator('.dh-main')).toContainText('찾는 문서가 없어요');
    await expect(page.locator('#dh-detail')).toHaveText('');
    await page.getByRole('button', { name: '검색어 지우기' }).click();
    await page.getByRole('link', { name: /전기 요금/ }).click();
    await expect(title).toHaveText(/전기 요금/);
    await page.getByLabel('제목으로 찾기').fill('없는 글');
    await expect(page.locator('.dh-main')).toContainText('찾는 문서가 없어요');
    await expect(title).toHaveText(/전기 요금/);
  });

  test('PC에서 고친 제목과 삭제가 옆 목록에 바로 보인다', async ({ page }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: /주간 회의/ }).click();
    await page.getByRole('link', { name: '수정', exact: true }).click();
    await page.getByLabel('제목', { exact: true }).fill('고친 회의');
    await page.getByRole('button', { name: '저장하기' }).click();
    await page.getByRole('button', { name: '확인하고 저장하기' }).click();
    await expect(page.locator('.dh-list li').first()).toContainText('고친 회의');
    // 연 글과, 목록만 연 화면에 저절로 보인 글을 차례로 지운다.
    for (const gone of ['고친 회의', '1월 고객 설문']) {
      await expect(page.locator('#dh-doc-title')).toContainText(gone);
      await page.getByRole('button', { name: '관리', exact: true }).click();
      await page.getByRole('button', { name: '삭제', exact: true }).click();
      await page.getByRole('button', { name: '삭제하기' }).click();
      await expect(page.locator('.dh-main')).not.toContainText(gone);
      await expect(page.locator('#dh-doc-title')).not.toContainText(gone);
    }
    await expect(page.locator('#dh-doc-title')).toHaveText(/제주 3박/);
  });

  test('키보드만으로 세 칸을 오간다', async ({ page }, info) => {
    oneProject(info.project.name);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/documents?mock=normal');
    await expect(page.locator('#dh-doc-title')).toBeVisible();
    const tabTo = async (target: ReturnType<Page['locator']>, limit: number) => {
      for (let step = 0; step < limit; step += 1) {
        await page.keyboard.press('Tab');
        if (await target.evaluate((node) => node === document.activeElement)) return;
      }
      throw new Error('Tab으로 닿지 못했다');
    };
    const jump = page.getByRole('button', { name: '열린 글로 건너뛰기' });
    await tabTo(jump, 10);
    await expect(jump).toHaveCSS('opacity', '1');
    await page.keyboard.press('Enter');
    await expect(page.locator('#dh-doc-title')).toBeFocused();

    await jump.focus();
    await tabTo(page.getByRole('link', { name: /^공부/ }), 4);
    await page.keyboard.press('Enter');
    await expect(page.locator('.dh-list li')).toHaveCount(2);
    await tabTo(page.getByLabel('제목으로 찾기'), 6);
    await tabTo(page.getByRole('link', { name: /전기 요금/ }), 2);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: /전기 요금/ })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('link', { name: '수정', exact: true })).toBeFocused();
  });

  test('저장하는 동안에도 막대가 한 줄이고 글이 밀리지 않는다', async ({ page }, info) => {
    oneProject(info.project.name);
    for (const width of [320, 360, 375, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/documents?mock=normal');
      await page.getByRole('link', { name: /전기 요금/ }).click();
      await page.getByRole('link', { name: '수정', exact: true }).click();
      await page.getByLabel('내용').fill('고친 글');
      expect((await boxOf(page, '.dh-bar')).height).toBeLessThan(70);
      const [before, during] = await page.evaluate(async () => {
        // 넘긴 자리가 함께 바뀌어도 놓치지 않게 문서 안의 위치로 잰다.
        const top = () =>
          document.getElementById('dh-title')!.getBoundingClientRect().top + window.scrollY;
        const idle = top();
        document.querySelector<HTMLButtonElement>('.dh-bar [type=submit]')!.click();
        await new Promise((done) => requestAnimationFrame(done));
        document.querySelector<HTMLButtonElement>('.dh-dialog [data-first-focus]')!.click();
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        const busy = document.querySelector('.dh-editor')!.hasAttribute('data-busy');
        return [idle, busy ? top() : Number.NaN];
      });
      expect(during).toBe(before);
      await expect(page.getByText('저장했어요.')).toBeVisible();
    }
  });

  test('미리보기를 보고 오면 쓰던 자리로 돌아온다', async ({ page }) => {
    await page.goto('/documents/new?mock=normal');
    await page.getByLabel('내용').fill('줄\n'.repeat(120));
    await page.evaluate(() => window.scrollTo(0, 1500));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(1500);
    await page.getByRole('button', { name: '미리보기' }).click();
    await expect(page.getByLabel('내용')).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: '쓰기', exact: true }).click();
    expect(await page.evaluate(() => window.scrollY)).toBe(1500);
  });

  test('저장에 실패하면 초점이 누른 단추에 남는다', async ({ page }) => {
    await page.goto('/documents?mock=conflict');
    await page.getByRole('link', { name: /전기 요금/ }).click();
    await page.getByRole('link', { name: '수정', exact: true }).click();
    await page.getByLabel('내용').fill('고친 글');
    const save = page.getByRole('button', { name: '저장하기', exact: true });
    await save.focus();
    await page.keyboard.press('Enter');
    // 첫 저장이라 안내가 먼저 열리고, 초점은 확인 단추에 있다.
    await expect(page.getByRole('button', { name: '확인하고 저장하기' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('저장하지 못했어요');
    await expect(save).toBeFocused();
  });

  test('창 안에서 실패하면 초점이 창에, 창이 닫히면 관리 단추에 남는다', async ({ page }) => {
    await page.goto('/documents?mock=conflict');
    await page.getByRole('button', { name: '카테고리 관리' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('새 카테고리').fill('공부');
    const make = dialog.getByRole('button', { name: '만들기' });
    // 첫 저장이라 안내가 먼저 열린다. 확인한 뒤의 실패에서 초점을 본다.
    await make.click();
    await page.getByRole('button', { name: '확인하고 저장하기' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await make.focus();
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(make).toBeFocused();
    await page.keyboard.press('Escape');

    await page.getByRole('link', { name: /전기 요금/ }).click();
    await page.getByRole('button', { name: '관리', exact: true }).click();
    await page.getByRole('button', { name: '이동', exact: true }).click();
    await dialog.getByLabel('여행').check();
    await dialog.getByRole('button', { name: '옮기기' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('다른 곳에서 먼저 바뀌었어요');
    await expect(page.getByRole('button', { name: '관리', exact: true })).toBeFocused();
  });

  test('PC에서 처음부터 폭에 맞는 칸으로 불러온다', async ({ page }, info) => {
    oneProject(info.project.name);
    await page.addInitScript(() => {
      const seen: (string | null)[] = [];
      Object.assign(window, { seen });
      new MutationObserver(() => {
        const now = document.querySelector('.document-hub')?.getAttribute('data-columns');
        if (now && seen.at(-1) !== now) seen.push(now);
      }).observe(document, { childList: true, subtree: true, attributes: true });
    });
    for (const [width, columns] of [
      [1000, '2'],
      [1280, '3'],
    ] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/documents?mock=normal');
      await expect(page.locator('.dh-list').first()).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([
        columns,
      ]);
    }
  });

  test('끝난 일과 남은 일이 다르게 보이고, 쓰기 안내는 좁고 큰 글자에서도 넘치지 않는다', async ({
    page,
  }, info) => {
    oneProject(info.project.name);
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: /전기 요금/ }).click();
    const paint = (name: string) =>
      page
        .getByRole('checkbox', { name })
        .first()
        .evaluate((box) => getComputedStyle(box).backgroundColor);
    expect(await paint('끝낸 일')).not.toBe(await paint('남은 일'));
    await expect(page.getByRole('checkbox', { name: '끝낸 일' }).first()).toBeDisabled();
    for (const width of [375, 320])
      for (const state of ['normal', 'empty']) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(`/documents${state === 'normal' ? '/new' : ''}?mock=${state}`);
        await expect(page.getByText(/주민등록번호/)).toBeVisible();
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.addStyleTag({ content: 'html{font-size:200%}' });
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
  });

  test('글자를 두 배로 키우거나 200%로 확대해도 넘치지 않는다', async ({ page }, info) => {
    oneProject(info.project.name);
    // 1280px 창을 200%로 확대하면 화면은 640px 폭으로 놓인다.
    await page.setViewportSize({ width: 640, height: 400 });
    await page.goto('/documents?mock=normal');
    await page.getByRole('link', { name: /전기 요금/ }).click();
    await expect(page.getByRole('link', { name: '← 문서 목록' })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: 'html{font-size:200%}' });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.getByRole('link', { name: '← 문서 목록' }).click();
    await expect(page.getByLabel('제목으로 찾기')).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});
