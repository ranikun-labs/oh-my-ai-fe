// RPL-557: Google 로그인 스위치를 켠 빌드와 끈 빌드를 실제 브라우저에서 확인한다.
// 화면과 버튼을 모두 켠 빌드(VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true, VITE_DEVAI_GOOGLE_BUTTON_ENABLED=true, 승인 Origin)는 DEVAI_GOOGLE_MOCK_E2E=1로,
// 화면만 켜고 버튼을 숨긴 빌드는 DEVAI_GOOGLE_SCREENS_E2E=1로 돌린다. 둘 다 없으면 끈 빌드 검사만 돈다.
// 서버와 Google은 모두 page.route 모의다. 모의를 벗어난 요청은 이름 해석 단계에서 막아 실제 서버로 나가지 않는다.
import { expect, test, type Page } from '@playwright/test';

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const GOOGLE_ON = env?.DEVAI_GOOGLE_MOCK_E2E === '1';
const SCREENS_ONLY = env?.DEVAI_GOOGLE_SCREENS_E2E === '1';
const API = 'https://api.devai.ranikunlabs.com';
const START = `${API}/api/v1/auth/dev-ai/google/start`;
const SIGNUP = '/api/v1/auth/dev-ai/google/signup';
const REFRESH = '/api/v1/auth/dev-ai/session/refresh';
const HASH = 'd'.repeat(64);
const ENTRY = `clientId=client_1&interactionUid=uid-1&bindingHash=${HASH}&scope=docs%3Aread`;
const BUTTON = 'Google로 계속하기';

// public/_headers와 같은 값. 운영 응답처럼 문서에 붙여, 이 헤더가 전체 페이지 이동과 복귀를 막지 않는지 본다.
// 값이 _headers와 같은지는 static-hosting.test.ts가 고정한다. vite preview는 _headers를 적용하지 않는다.
const DEPLOY_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

test.use({
  launchOptions: {
    args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'],
  },
});

async function applyDeployHeaders(page: Page) {
  await page.route('http://127.0.0.1:*/**', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...DEPLOY_HEADERS } });
  });
}

const jumpTo = (url: string) =>
  `<!doctype html><script>location.replace(${JSON.stringify(url)})</script>`;

// 시작 → Google → 완료 화면 왕복을 모의한다. 서버의 302 대신 페이지 이동으로 흉내 낸다(모의 응답의 302 뒤 요청은 가로채지 못한다).
async function mockRoundTrip(page: Page, origin: string, completeQuery: string) {
  const seen: { starts: string[]; api: { path: string; bearer: string | null }[] } = {
    starts: [],
    api: [],
  };
  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/google/start')) {
      seen.starts.push(request.url());
      return route.fulfill({
        contentType: 'text/html',
        body: jumpTo('https://accounts.google.com/o/oauth2/v2/auth?mock=1'),
      });
    }
    seen.api.push({
      path: url.pathname,
      bearer: (await request.headerValue('authorization')) ?? null,
    });
    if (url.pathname === REFRESH)
      // Google을 다녀오기 전에는 로그인이 없다. 로그인 화면은 이때 입력칸을 그대로 둔다.
      if (seen.starts.length === 0) return route.fulfill({ status: 400, body: '{}' });
    if (url.pathname === REFRESH)
      return route.fulfill({
        contentType: 'application/json',
        body: '{"accessToken":"synthetic-access","tokenType":"Bearer","expiresIn":900}',
      });
    return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
  });
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: jumpTo(`${origin}/login/google/complete?${completeQuery}`),
    }),
  );
  return seen;
}

test.describe('Google 스위치를 켠 빌드', () => {
  test.skip(!GOOGLE_ON && !SCREENS_ONLY, 'Google 화면을 켠 빌드가 있을 때만 돈다.');

  test('버튼을 숨긴 빌드: 입구에는 Google이 없고, 시작 주소를 직접 열면 로그인을 마친다', async ({
    page,
    baseURL,
  }) => {
    test.skip(!SCREENS_ONLY, '버튼을 숨긴 빌드에서만 돈다.');
    for (const path of ['/', '/login/', `/login/?${ENTRY}`, '/beta/signup']) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      if (path !== '/') await expect(page.getByLabel('이메일', { exact: true })).toBeVisible();
      await expect(page.locator('main')).not.toContainText('Google');
      expect(await page.content()).not.toContain('google/start');
    }
    const seen = await mockRoundTrip(page, baseURL ?? '', '');
    await page.goto(START);
    await expect(page.getByRole('heading', { name: '로그인했어요' })).toBeVisible();
    expect(seen.api.map(({ path }) => path)).toEqual([REFRESH]);
  });

  test('로그인·가입 화면에 누르기 쉬운 버튼이 있고 가로로 넘치지 않는다', async ({ page }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    for (const path of ['/login', '/beta/signup']) {
      await page.goto(path);
      const button = page.getByRole('link', { name: BUTTON });
      await expect(button).toHaveAttribute('href', START);
      const box = await button.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });

  // 운영(auto-trailing-slash)은 /login을 /login/으로 보내 dist/login/index.html을 준다. vite preview는 /login에 루트 HTML을 주므로
  // 처음부터 /login/로 연다. 미리 만든 HTML은 진입값을 모르므로 버튼을 두지 않는다. 화면이 뜬 뒤에는 진입값 4개가 붙은 버튼이 있어야 한다.
  test('Claude 연결 중이면 진입값 4개가 시작 주소에 그대로 붙는다', async ({ page }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    const response = await page.goto(`/login/?${ENTRY}`);
    const html = (await response?.text()) ?? '';
    expect(html).toContain('data-render-path="/login"');
    expect(html).not.toContain('google/start');
    await expect(page.getByRole('link', { name: BUTTON })).toHaveCount(1);
    await expect(page.getByRole('link', { name: BUTTON })).toHaveAttribute(
      'href',
      `${START}?${ENTRY}`,
    );
    const href = await page.getByRole('link', { name: BUTTON }).getAttribute('href');
    expect(Object.fromEntries(new URL(href ?? '').searchParams)).toEqual({
      clientId: 'client_1',
      interactionUid: 'uid-1',
      bindingHash: HASH,
      scope: 'docs:read',
    });
  });

  test('웹 로그인: 운영 보안 헤더에서 Google 왕복 뒤 로그인 완료를 보인다', async ({
    page,
    baseURL,
  }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    await applyDeployHeaders(page);
    const seen = await mockRoundTrip(page, baseURL ?? '', '');
    await page.goto('/login');
    await page.getByRole('link', { name: BUTTON }).click();
    await expect(page.getByRole('heading', { name: '로그인했어요' })).toBeVisible();
    expect(seen.starts).toEqual([START]);
    // 로그인 화면을 열 때 한 번, Google에서 돌아와 한 번.
    expect(seen.api.map(({ path }) => path)).toEqual([REFRESH, REFRESH]);
  });

  test('Claude 연결: 왕복 뒤 동의 화면으로 가고 주소에 진입값·토큰이 남지 않는다', async ({
    page,
    baseURL,
  }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    await applyDeployHeaders(page);
    const seen = await mockRoundTrip(page, baseURL ?? '', ENTRY);
    await page.goto(`/login/?${ENTRY}`);
    await page.getByRole('link', { name: BUTTON }).click();
    await expect(page).toHaveURL(`${baseURL}/oauth/consent`);
    await expect.poll(() => seen.api.length).toBeGreaterThan(1);
    expect(seen.starts).toEqual([`${START}?${ENTRY}`]);
    expect(seen.api[0]?.path).toBe(REFRESH);
    // 동의 화면의 첫 요청은 복구한 Access를 쓴다.
    expect(seen.api[1]?.path).toBe('/api/v1/auth/dev-ai/consent/token');
    expect(seen.api[1]?.bearer).toBe('Bearer synthetic-access');
  });

  // Google 이용자의 연결 해제: 새 로그인 → 계정 확인 → 해제 시작 → 돌아와 다시 확인 → 이동. 주소와 저장소에 이메일·토큰이 없다.
  test('연결 해제: 새로 로그인하고 계정을 두 번 확인한 뒤에만 끊으러 간다', async ({
    page,
    baseURL,
  }) => {
    await mockRoundTrip(page, baseURL ?? '', '');
    const calls: { path: string; bearer: string | null }[] = [];
    await page.route(
      (url) => url.origin === API && !url.pathname.endsWith('/google/start'),
      async (route) => {
        const path = new URL(route.request().url()).pathname;
        calls.push({ path, bearer: await route.request().headerValue('authorization') });
        const body =
          path === REFRESH
            ? { accessToken: 'synthetic-access', maskedEmail: 's***@example.test' }
            : { nonce: 'synthetic-nonce', expiresAt: Math.floor(Date.now() / 1000) + 60 };
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
      },
    );
    await page.route('https://oauth.devai.ranikunlabs.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: route.request().url().includes('/disconnect/start')
          ? jumpTo(`${baseURL}/oauth/disconnect#interactionUid=uid-1&bindingHash=${HASH}`)
          : '<!doctype html><p>mock consume</p>',
      }),
    );
    const check = async (name: string) => {
      const size = page.viewportSize();
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        if (env?.DEVAI_AUTH_SHOTS_DIR)
          await page.screenshot({
            path: `${env.DEVAI_AUTH_SHOTS_DIR}/${name}-${width}.png`,
            fullPage: true,
          });
      }
      if (size) await page.setViewportSize(size);
    };
    const stored = () =>
      page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]));

    await page.goto('/connect');
    const start = page.getByRole('link', { name: 'Google로 로그인하고 연결 끊기' });
    await expect(start).toHaveAttribute('href', START);
    await check('google-disconnect-start');
    await start.click();
    await expect(page.getByText(/s\*\*\*@example\.test 계정으로 로그인했어요/)).toBeVisible();
    await check('google-disconnect-continue');
    expect(calls.map(({ path }) => path)).toEqual([REFRESH]);

    await page.getByRole('button', { name: '연결 해제 계속하기' }).click();
    await expect(page.getByText(/s\*\*\*@example\.test 계정의 AI 연결을 끊을까요/)).toBeVisible();
    await expect(page).toHaveURL(`${baseURL}/oauth/disconnect`);
    await check('google-disconnect-confirm');
    expect(calls.map(({ path }) => path)).toEqual([REFRESH, REFRESH]);
    expect(await stored()).not.toMatch(/synthetic|example\.test/);

    await page.getByRole('button', { name: '이 계정의 연결 끊기' }).click();
    await expect(page.getByText('mock consume')).toBeVisible();
    expect(calls[2]).toEqual({
      path: '/api/v1/auth/dev-ai/disconnect/handoff',
      bearer: 'Bearer synthetic-access',
    });
    expect(calls).toHaveLength(3);
  });

  test('오류로 돌아오면 안내만 보이고 서버를 다시 부르지 않는다', async ({ page, baseURL }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    const seen = await mockRoundTrip(page, baseURL ?? '', `${ENTRY}&error=general_error`);
    await page.goto(`/login/?${ENTRY}`);
    await page.getByRole('link', { name: BUTTON }).click();
    await expect(page.getByText('Google 로그인을 마치지 못했어요')).toBeVisible();
    await expect(page.getByRole('link', { name: '이메일로 회원가입' })).toBeVisible();
    expect(seen.api).toEqual([]);
  });

  // 신규 가입 확인. 계정이 그대로인지 다시 조회한 뒤에만 보내고, 연결 중이었으면 허용 화면으로 이어진다.
  test('가입 확인: 확인란을 켜야 보내고, 주소와 저장소에 값을 남기지 않는다', async ({
    page,
    baseURL,
  }) => {
    const calls: { method: string; path: string; body: string | null }[] = [];
    await page.route(`${API}/**`, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      calls.push({ method: request.method(), path, body: request.postData() });
      const json = (status: number, body: unknown) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === SIGNUP)
        return json(200, {
          kind: 'signup',
          maskedEmail: 's***@example.test',
          termsVersion: '1.0',
          ageRequired: true,
          expiresIn: 600,
        });
      if (path === `${SIGNUP}/confirm`)
        return json(200, {
          accessToken: 'synthetic-access',
          tokenType: 'Bearer',
          entry: {
            clientId: 'client_1',
            interactionUid: 'uid-1',
            bindingHash: HASH,
            scope: 'docs:read',
          },
        });
      return json(503, {});
    });
    // 처리방침 버전은 화면을 연 날짜로 정해진다. 시행일이 지난 날로 고정한다.
    await page.clock.setFixedTime(new Date('2027-01-04T00:00:00Z'));
    await page.goto('/login/google/confirm?result=signup_confirm');
    await expect(page.getByText('s***@example.test')).toBeVisible();
    await page.getByRole('button', { name: '가입하기' }).click();
    await expect(page.getByRole('checkbox', { name: /만 14세 이상/ })).toBeFocused();
    expect(calls.map((call) => call.method)).toEqual(['GET']);
    await page.getByRole('checkbox', { name: /만 14세 이상/ }).check();
    await page.getByRole('checkbox', { name: /이용약관/ }).check();
    await page.getByRole('button', { name: '가입하기' }).click();
    await expect(page).toHaveURL(`${baseURL}/oauth/consent`);
    expect(calls.slice(0, 3)).toEqual([
      { method: 'GET', path: SIGNUP, body: null },
      { method: 'GET', path: SIGNUP, body: null },
      {
        method: 'POST',
        path: `${SIGNUP}/confirm`,
        body: '{"ageConfirmed":true,"termsAgreed":true,"termsVersion":"1.0","privacyNoticeVersion":"1.1"}',
      },
    ]);
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    );
    expect(stored).not.toMatch(/synthetic-access|example\.test|uid-1/);
  });

  // 화면만 켜고 서버는 끈 상태. 앱 밖의 빈 404로 나가므로 서버를 먼저 켜야 한다. 뒤로 가면 로그인 화면이 다시 쓸 수 있어야 한다.
  test('서버가 꺼져 있으면 앱을 벗어나고, 뒤로 가면 로그인 화면으로 돌아온다', async ({ page }) => {
    test.skip(!GOOGLE_ON, '버튼을 켠 빌드에서만 돈다.');
    await page.route(`${API}/**`, (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{"status":404}' }),
    );
    await page.goto('/login');
    await page.getByRole('link', { name: BUTTON }).click();
    await expect(page).toHaveURL(START);
    await expect(page.getByRole('link', { name: '로그인' })).toHaveCount(0);
    await page.goBack();
    await expect(page.getByLabel('이메일', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: BUTTON })).toBeVisible();
  });
});

const SIGNUP_READY = env?.DEVAI_MOCK_E2E === '1';

test.describe('Google 스위치를 끈 빌드', () => {
  test.skip(GOOGLE_ON || SCREENS_ONLY, 'Google을 끈 빌드에서만 돈다.');

  test('버튼과 시작 주소가 없고, 완료 주소로 들어와도 요청하지 않는다', async ({ page }) => {
    const loginReady = SIGNUP_READY || env?.DEVAI_LOGIN_ONLY_E2E === '1';
    const external: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith('http://127.0.0.1:')) external.push(request.url());
    });
    for (const path of ['/login/', `/login/?${ENTRY}`, '/beta/signup']) {
      await page.goto(path);
      // 가입이 닫힌 빌드의 가입 화면은 입력칸 없이 준비 중만 알린다.
      if (path === '/beta/signup' && !SIGNUP_READY)
        await expect(page.getByText(/가입은 준비 중이에요/)).toBeVisible();
      else await expect(page.getByLabel('이메일', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: BUTTON })).toHaveCount(0);
      await expect(page.getByText(/Google로 가입하면/)).toHaveCount(0);
      expect(await page.content()).not.toContain('google/start');
      // 확인 요청이 나가기 전에 다음 화면으로 넘어가지 않게 기다린다.
      if (path === '/login/' && loginReady) await expect.poll(() => external.length).toBe(1);
    }
    for (const path of ['/login/google/complete', '/login/google/confirm?result=signup_confirm']) {
      await page.goto(path);
      await expect(page.getByText(/Google 로그인은 아직 열리지 않았어요/)).toBeVisible();
    }
    // 로그인이 되는 빌드는 로그인 화면을 열 때 남은 로그인을 한 번 확인한다. 그 밖의 요청은 없다.
    expect(external).toEqual(loginReady ? [`${API}${REFRESH}`] : []);
  });
});
