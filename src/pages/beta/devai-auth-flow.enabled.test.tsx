// 인증 플래그 켜짐: 로그인 화면 -> 새 클라이언트 Access -> 동의 화면(G4 발급 -> 버튼 활성 -> G2 확정), 401 복구(refresh 1회). 모든 값은 합성이다.
// 스위치 원본만 켜고, 새 클라이언트는 실제 구현을 쓰되 fetch만 가짜로 주입한다(실제 네트워크 요청 없음).
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

const SCOPE = 'docs:read search.run';
const ENTRY = {
  clientId: 'c1',
  interactionUid: 'u1',
  bindingHash: 'f'.repeat(64),
  scope: SCOPE,
};
const NONCE = 'N'.repeat(43);
const TARGETS = {
  confirmUrl: `${APPROVED_BETA_API_ORIGIN}/consent/confirm`,
  tokenUrl: `${APPROVED_BETA_API_ORIGIN}/consent/token`,
  codeRequestUrl: `${APPROVED_BETA_API_ORIGIN}/code/request`,
  codeConfirmUrl: `${APPROVED_BETA_API_ORIGIN}/code/confirm`,
};
const OAUTH = 'https://oauth.example.test';
const CLIENT_NAME = '합성 클라이언트 앱';

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

// 서버 대역: 로그인은 tok-1, refresh는 tok-2를 준다. 동의 API는 현재 유효한 토큰(validBearer)만 받는다.
function makeServer(opts: {
  refreshOk: boolean;
  // refresh의 응답을 바꾼다. 없으면 refreshOk를 따른다.
  refresh?: () => Response | Promise<Response>;
  validBearer: () => string;
  loginTokens?: string[];
  confirmStatus?: () => number;
  // 동의 API의 거절 응답(상태와 본문). null이면 정상 응답이다.
  refuse?: (path: string) => [number, unknown] | null;
  // 첫 연결 확인 코드 요청을 네트워크 오류로 끊는다.
  rejectCodeRequest?: boolean;
  // 첫 연결 확인 코드 요청에만 401을 돌려준다(갱신 뒤 재요청 시험용).
  unauthorizeFirstCodeRequest?: boolean;
}) {
  let logins = 0;
  const calls: { path: string; auth: string | undefined; credentials?: string; body?: unknown }[] =
    [];
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url).replace(APPROVED_BETA_API_ORIGIN, '');
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    calls.push({
      path,
      auth,
      credentials: init?.credentials,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    if (path === '/code/request' && opts.unauthorizeFirstCodeRequest) {
      opts.unauthorizeFirstCodeRequest = false;
      return json(401, { error: 'UNAUTHENTICATED' });
    }
    if (path === '/code/request' && opts.rejectCodeRequest) {
      opts.rejectCodeRequest = false;
      throw new TypeError('synthetic');
    }
    if (path === DEVAI_AUTH_PATHS.login) {
      const tokens = opts.loginTokens ?? ['tok-1'];
      const token = tokens[Math.min(logins, tokens.length - 1)];
      logins += 1;
      return json(200, { accessToken: token });
    }
    if (path === DEVAI_AUTH_PATHS.refresh) {
      if (opts.refresh) return opts.refresh();
      return opts.refreshOk
        ? json(200, { accessToken: 'tok-2' })
        : json(400, { error: 'invalid_grant' });
    }
    if (path === DEVAI_AUTH_PATHS.logout) return json(200);
    if (auth !== `Bearer ${opts.validBearer()}`) return json(401);
    const refused = opts.refuse?.(path) ?? null;
    if (refused !== null) return json(refused[0], refused[1]);
    if (path === '/consent/token') {
      return json(200, {
        consentToken: 'ct',
        expiresIn: 300,
        client: { name: CLIENT_NAME, scopes: SCOPE },
      });
    }
    const status = opts.confirmStatus?.() ?? 200;
    if (status !== 200) return json(status);
    return json(200, { nonce: NONCE, expiresAt: 1_800_000_000 });
  });
  return { fetchImpl, calls };
}

// 동의 화면은 request·consentTargets 없이 기본 연결로 렌더한다(앱 라우터와 같은 조건). 연결 대상은 클라이언트 모듈이 제공한다.
async function setup(server: ReturnType<typeof makeServer>, start = '/login') {
  vi.resetModules();
  vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
  vi.doMock('@/lib/devai-auth', async () => {
    const { DEVAI_AUTH_PATHS: paths } = await import('@/constants/devai-auth');
    return {
      devAiAuth: createDevAiAuthClient({
        origin: APPROVED_BETA_API_ORIGIN,
        enabled: true,
        paths,
        fetchImpl: server.fetchImpl as unknown as typeof fetch,
      }),
      devAiConsentTargets: TARGETS,
    };
  });
  const { LoginPage } = await import('@/pages/beta/LoginPage');
  const { OAuthConsentPage } = await import('@/pages/beta/OAuthPages');
  const session = await import('@/lib/beta-api/session');
  const navigateTo = vi.fn();
  const { GoogleLoginCompletePage } = await import('@/pages/beta/GoogleLoginCompletePage');
  render(
    <MemoryRouter
      initialEntries={[
        { pathname: start, search: `?${new URLSearchParams(ENTRY as Record<string, string>)}` },
      ]}
    >
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/login/google/complete" element={<GoogleLoginCompletePage available />} />
        <Route
          path="/oauth/consent"
          element={
            <OAuthConsentPage
              oauthHost={OAUTH}
              fetchImpl={server.fetchImpl as unknown as typeof fetch}
              navigateTo={navigateTo}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { navigateTo, session };
}

afterEach(() => {
  cleanup();
  vi.doUnmock('@/constants/devai-auth-flag');
  vi.doUnmock('@/lib/devai-auth');
  vi.resetModules();
});

const LOADING = '요청 정보를 불러오고 있어요. 처음에는 10초 넘게 걸릴 수 있어요.';
const CONSENT_WARNING =
  /요청 정보를 확인할 수 없어요|요청 권한을 확인할 수 없어|요청 정보가 확인되기 전에는|다시 시작해 주세요/;

// 지정한 경로의 응답만 붙잡아 둔다. release를 부르면 원래 응답(또는 넘긴 응답)을 준다.
function holdPath(server: ReturnType<typeof makeServer>, path: string) {
  const original = server.fetchImpl.getMockImplementation()!;
  let release: (response?: Response | Error) => void = () => {};
  const gate = new Promise<Response | Error | undefined>((resolve) => (release = resolve));
  server.fetchImpl.mockImplementation(async (url, init) => {
    if (!String(url).endsWith(path)) return original(url, init);
    const held = await gate;
    const real = await original(url, init);
    if (held instanceof Error) throw held;
    return held ?? real;
  });
  return (response?: Response | Error) => release(response);
}

function expectOnlyLoading() {
  expect(screen.getByRole('status')).toHaveTextContent(LOADING);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(document.body.textContent).not.toMatch(CONSENT_WARNING);
  expect(document.body.textContent).not.toMatch(/30일|90일|로그인한 계정/);
  expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
}

async function login() {
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'synthetic-user' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw' } });
  fireEvent.click(screen.getByRole('button', { name: /로그인/ }));
}

const shownAccount = () => document.querySelectorAll('.consent-app dd')[1]?.textContent ?? null;
const tokenCalls = (s: ReturnType<typeof makeServer>) =>
  s.calls.filter((c) => c.path === '/consent/token');
const confirmCalls = (s: ReturnType<typeof makeServer>) =>
  s.calls.filter((c) => c.path === '/consent/confirm');
const pathCalls = (s: ReturnType<typeof makeServer>, p: string) =>
  s.calls.filter((c) => c.path === p);

describe('플래그 켜짐: 동의 화면 진입 -> G4 -> 버튼 활성 -> G2', () => {
  it('진입하면 G4를 1회 호출하고 응답의 client.name·scopes를 표시하며 허용·거부 버튼이 활성화된다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    const { session } = await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    expect(screen.getByRole('button', { name: '거부하기' })).toBeEnabled();
    expect(screen.queryByText(/준비 중/)).toBeNull();
    // 표시는 G4 응답 기준이다.
    expect(screen.getByText(CLIENT_NAME)).toBeInTheDocument();
    expect(screen.getByText('docs:read')).toBeInTheDocument();
    expect(screen.getByText('search.run')).toBeInTheDocument();
    // G4 호출: 새 Access, scope 포함, 호출 1회. 아직 확정은 보내지 않는다.
    const t = tokenCalls(server);
    expect(t).toHaveLength(1);
    expect(t[0].auth).toBe('Bearer tok-1');
    expect(t[0].body).toEqual({ clientId: 'c1', interactionUid: 'u1', scope: SCOPE });
    expect(confirmCalls(server)).toHaveLength(0);
    expect(session.getAccessToken()).toBeNull();
    expect(pathCalls(server, DEVAI_AUTH_PATHS.login)[0].credentials).toBe('include');
  });

  it('허용을 누르면 진입 때 받은 토큰으로 G2를 1회 보내고 nonce 주소로 이동한다(G4 재호출 없음)', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    const { navigateTo } = await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    fireEvent.click(allow);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(navigateTo).toHaveBeenCalledWith(`${OAUTH}/oauth/login/callback?nonce=${NONCE}`);
    expect(tokenCalls(server)).toHaveLength(1);
    const c = confirmCalls(server);
    expect(c).toHaveLength(1);
    expect(c[0].auth).toBe('Bearer tok-1');
    expect(c[0].body).toEqual({
      clientId: 'c1',
      interactionUid: 'u1',
      bindingHash: 'f'.repeat(64),
      consentToken: 'ct',
      scope: SCOPE,
    });
  });

  it('로그인한 계정을 가려서 보이고 원래 아이디는 화면에 남기지 않는다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    await setup(server);
    await login();
    expect(await screen.findByText('로그인한 계정')).toBeVisible();
    expect(shownAccount()).toBe('synt****');
    expect(document.body.innerHTML).not.toContain('synthetic-user');
  });

  it('이메일로 로그인해도 로그인한 계정을 가려서 보이고 원래 이메일은 화면에 남기지 않는다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    await setup(server);
    fireEvent.change(screen.getByLabelText('이메일'), { target: { value: 'person@example.test' } });
    fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw' } });
    fireEvent.click(screen.getByRole('button', { name: /로그인/ }));
    expect(await screen.findByText('로그인한 계정')).toBeVisible();
    expect(shownAccount()).toBe('p***@example.test');
    expect(document.body.innerHTML).not.toContain('person@example.test');
  });

  it('로그인 정보를 갱신하면 다른 계정일 수 있어 예전 표시를 이어 쓰지 않는다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-2' });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    expect(shownAccount()).toBeNull();
    expect(screen.queryByText('로그인한 계정')).toBeNull();
  });

  it('갱신한 응답에 가린 이메일이 있으면 그 계정을 보인다', async () => {
    const server = makeServer({
      refreshOk: true,
      refresh: () => json(200, { accessToken: 'tok-2', maskedEmail: 's***@example.test' }),
      validBearer: () => 'tok-2',
    });
    await setup(server, '/login/google/complete');
    await waitFor(() => expect(shownAccount()).toBe('s***@example.test'));
  });

  it('화면을 연 뒤 계정이 바뀌면 허용하지 않고 새 계정을 보여 준 뒤 다시 묻는다', async () => {
    let valid = 'tok-1';
    const server = makeServer({
      refreshOk: true,
      validBearer: () => valid,
      loginTokens: ['tok-1', 'tok-9'],
    });
    await setup(server);
    await login();
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
    expect(shownAccount()).toBe('synt****');
    const { devAiAuth } = await import('@/lib/devai-auth');
    valid = 'tok-9';
    await devAiAuth.login({ loginId: 'other-user', password: 'synthetic-pw' });
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    await waitFor(() => expect(shownAccount()).toBe('othe****'));
    expect(confirmCalls(server)).toHaveLength(0);
  });

  it('G4가 401이면 refresh 1회 뒤 새 토큰으로 G4를 1회만 다시 받아 버튼이 활성화된다', async () => {
    let valid = 'tok-2';
    const server = makeServer({ refreshOk: true, validBearer: () => valid });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(tokenCalls(server).map((c) => c.auth)).toEqual(['Bearer tok-1', 'Bearer tok-2']);
    valid = 'tok-2';
  });

  it('G4가 401이고 refresh가 실패하면 로그아웃 상태가 되고 로그인 안내를 보이며 G4를 반복하지 않는다', async () => {
    const server = makeServer({ refreshOk: false, validBearer: () => 'never' });
    await setup(server);
    await login();
    expect(await screen.findByRole('link', { name: '로그인하러 가기' })).toBeInTheDocument();
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(tokenCalls(server)).toHaveLength(1);
    expect(confirmCalls(server)).toHaveLength(0);
    const { defaultBearerProvider } = await import('@/lib/beta-api/bearer');
    expect(defaultBearerProvider()).toBeNull();
  });

  it('refresh 성공 뒤 재시도도 401이면 G4 2회, 서버 로그아웃 1회, Bearer와 기존 보관소 모두 null이다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'never' });
    const { session } = await setup(server);
    session.setAccessToken('legacy-leftover');
    await login();
    expect(await screen.findByRole('link', { name: '로그인하러 가기' })).toBeInTheDocument();
    expect(tokenCalls(server)).toHaveLength(2);
    expect(confirmCalls(server)).toHaveLength(0);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.logout)).toHaveLength(1);
    const { defaultBearerProvider } = await import('@/lib/beta-api/bearer');
    expect(defaultBearerProvider()).toBeNull();
    expect(session.getAccessToken()).toBeNull();
  });

  it('G2가 401이면 같은 토큰을 다시 보내지 않고 refresh 뒤 새 G4 토큰을 받아 다시 확인하게 한다', async () => {
    let valid = 'tok-1';
    const server = makeServer({ refreshOk: true, validBearer: () => valid });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    valid = 'tok-2'; // 서버가 tok-1을 만료시켰다고 본다.
    fireEvent.click(allow);
    await waitFor(() => expect(tokenCalls(server)).toHaveLength(2));
    expect(confirmCalls(server)).toHaveLength(1);
    expect(tokenCalls(server)[1].auth).toBe('Bearer tok-2');
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
  });

  it('G2가 503이면 막히지 않고 다시 준비하기로 새 G4 토큰을 받아 버튼이 다시 활성화된다', async () => {
    let status = 503;
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-1',
      confirmStatus: () => status,
    });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    fireEvent.click(allow);
    const retry = await screen.findByRole('button', { name: '다시 준비하기' });
    expect(confirmCalls(server)).toHaveLength(1);
    expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
    status = 200;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
    expect(tokenCalls(server)).toHaveLength(2);
    // 실패한 토큰은 다시 보내지 않았다(확정은 아직 1회).
    expect(confirmCalls(server)).toHaveLength(1);
  });

  it('토큰 만료가 가까우면 확정을 보내지 않고 G4를 1회 다시 받는다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    const realNow = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(realNow + 290_000); // 300초 토큰, 여유 30초
    fireEvent.click(allow);
    await waitFor(() => expect(tokenCalls(server)).toHaveLength(2));
    expect(confirmCalls(server)).toHaveLength(0);
    spy.mockRestore();
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
  });

  it('FE 안에서 Bearer가 바뀐 경우 refresh 없이 G4만 다시 받는다(서버 401과 구분)', async () => {
    let valid = 'tok-1';
    const server = makeServer({
      refreshOk: true,
      validBearer: () => valid,
      loginTokens: ['tok-1', 'tok-9'],
    });
    await setup(server);
    await login();
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    // 같은 탭의 다른 로그인으로 Access가 바뀐 상황을 만든다.
    const { devAiAuth } = await import('@/lib/devai-auth');
    valid = 'tok-9';
    await devAiAuth.login({ loginId: 'synthetic-user', password: 'synthetic-pw' });
    fireEvent.click(allow);
    await waitFor(() => expect(tokenCalls(server)).toHaveLength(2));
    expect(tokenCalls(server)[1].auth).toBe('Bearer tok-9');
    expect(confirmCalls(server)).toHaveLength(0);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
  });

  it('켜짐 경로에서 scope 없는 세 값 쿼리는 연결 요청 오류로 거부한다', async () => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
    const { parseConsentEntry, isConsentEntry } = await import('@/lib/beta-api/consent-entry');
    const three = {
      clientId: ENTRY.clientId,
      interactionUid: ENTRY.interactionUid,
      bindingHash: ENTRY.bindingHash,
    };
    expect(parseConsentEntry(`?${new URLSearchParams(three)}`)).toEqual({ kind: 'invalid' });
    expect(isConsentEntry(three)).toBe(false);
    expect(parseConsentEntry(`?${new URLSearchParams(ENTRY)}`).kind).toBe('ok');
  });
});

describe('플래그 꺼짐(기본): 동의 화면은 지금처럼 준비 중이다', () => {
  it('요청 정보와 연결 주소가 없으면 허용·거부 버튼은 준비 중이고 요청을 보내지 않는다', async () => {
    vi.resetModules();
    const fetchImpl = vi.fn();
    const { OAuthConsentPage } = await import('@/pages/beta/OAuthPages');
    render(
      <MemoryRouter initialEntries={['/oauth/consent']}>
        <OAuthConsentPage fetchImpl={fetchImpl as unknown as typeof fetch} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '거부하기 · 준비 중' })).toBeDisabled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('동의 화면: 요청 정보를 기다리는 동안', () => {
  const okServer = (extra: Partial<Parameters<typeof makeServer>[0]> = {}) =>
    makeServer({ refreshOk: true, validBearer: () => 'tok-1', ...extra });
  const tokenCalls = (server: ReturnType<typeof makeServer>) =>
    server.calls.filter((call) => call.path === '/consent/token').length;

  it('늦은 첫 응답을 기다리는 동안 안내 하나만 보이고, 응답이 오면 허용할 수 있다', async () => {
    const server = okServer();
    const release = holdPath(server, '/consent/token');
    await setup(server);
    await login();
    await screen.findByText(LOADING);
    expectOnlyLoading();
    expect(screen.getByRole('heading', { level: 1, name: '연결 허용 요청' })).toBeVisible();
    expect(document.querySelector('.connect-mark')).toBeNull();
    const live = screen.getByRole('status');
    release();
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(tokenCalls(server)).toBe(1);
    // 바뀐 제목을 읽어 주도록 기다릴 때와 같은 알림 구역의 글만 바뀐다.
    expect(screen.getByRole('status')).toBe(live);
    expect(live).toHaveTextContent('요청 정보를 확인했어요. 내용을 보고 허용할지 정해 주세요.');
  });

  it.each([
    ['네트워크 오류', () => new Error('synthetic network failure')],
    ['서버 오류', () => json(500, { error: 'GENERAL_FAILURE' })],
    ['만료', () => json(410, { error: 'EXPIRED' })],
  ])('%s로 끝나면 대기 안내 대신 경고를 보이고 다시 보내지 않는다', async (_name, reply) => {
    const server = okServer();
    const release = holdPath(server, '/consent/token');
    await setup(server);
    await login();
    await screen.findByText(LOADING);
    release(reply());
    expect(await screen.findByText('요청 정보를 확인할 수 없어요')).toBeVisible();
    expect(screen.queryByText(/30일|90일/)).toBeNull();
    expect(screen.getByText('허용 요청을 끝내지 못했어요')).toBeVisible();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
    expect(tokenCalls(server)).toBe(1);
  });

  it('다시 준비하기를 누른 뒤에도 기다리는 동안에는 안내 하나만 보인다', async () => {
    const server = okServer({ confirmStatus: () => 500 });
    await setup(server);
    await login();
    await screen.findByText(CLIENT_NAME);
    fireEvent.click(screen.getByRole('button', { name: '허용하기' }));
    const retry = await screen.findByRole('button', { name: '다시 준비하기' });
    const release = holdPath(server, '/consent/token');
    fireEvent.click(retry);
    await screen.findByText(LOADING);
    expectOnlyLoading();
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
    expect(tokenCalls(server)).toBe(2);
  });

  it('로그인 정보를 갱신하는 동안에도 안내 하나만 보이고, 갱신하지 못하면 로그인 안내만 남는다', async () => {
    const server = okServer({ refreshOk: false, validBearer: () => 'expired-elsewhere' });
    const release = holdPath(server, DEVAI_AUTH_PATHS.refresh);
    await setup(server);
    await login();
    await waitFor(() => expect(tokenCalls(server)).toBe(1));
    await screen.findByText(LOADING);
    expectOnlyLoading();
    release();
    expect(await screen.findByText('먼저 로그인해 주세요')).toBeVisible();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(document.body.textContent).not.toMatch(CONSENT_WARNING);
    expect(screen.queryAllByRole('status')).toHaveLength(0);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(tokenCalls(server)).toBe(1);
  });
});

describe('동의 화면에서 로그인으로 돌아가는 링크', () => {
  it('scope까지 넘겨 다시 로그인하면 같은 허용 화면으로 돌아온다', async () => {
    let valid = 'expired-elsewhere';
    const server = makeServer({ refreshOk: false, validBearer: () => valid });
    await setup(server);
    await login();
    const link = await screen.findByRole('link', { name: '로그인하러 가기' });
    const query = new URL(link.getAttribute('href')!, 'https://fe.example.test').searchParams;
    expect(Object.fromEntries(query)).toEqual(ENTRY);
    valid = 'tok-1';
    fireEvent.click(link);
    await login();
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled();
  });
});

describe('연결용 로그인 확인 거절', () => {
  const RECENT = { error: 'RECENT_LOGIN_REQUIRED' };
  const loginBodies = (s: ReturnType<typeof makeServer>) =>
    pathCalls(s, DEVAI_AUTH_PATHS.login).map((c) => c.body);

  it('연결 요청에서 온 로그인에는 그 요청의 값을 함께 보낸다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    await setup(server);
    await login();
    await screen.findByText(CLIENT_NAME);
    expect(loginBodies(server)).toEqual([
      { loginId: 'synthetic-user', password: 'synthetic-pw', interactionUid: 'u1' },
    ]);
  });

  it('다시 로그인은 한 번만 권하고, 또 거절되면 Claude에서 새로 시작하게 한다', async () => {
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-1',
      refuse: (path) => (path === '/consent/token' ? [403, RECENT] : null),
    });
    await setup(server);
    await login();
    const link = await screen.findByRole('link', { name: '다시 로그인하기' });
    expect(document.body.textContent).not.toMatch(CONSENT_WARNING);
    expect(screen.queryByRole('button', { name: '다시 준비하기' })).toBeNull();
    fireEvent.click(link);
    await login();
    expect(await screen.findByText('Claude에서 연결을 다시 시작해 주세요')).toBeVisible();
    expect(screen.getByText(/Dev AI 웹은 계속 쓸 수 있어요/)).toBeVisible();
    expect(screen.queryByRole('link', { name: /로그인하/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '다시 준비하기' })).toBeNull();
    // 누른 만큼만 요청한다. 갱신이나 자동 재시도가 없다.
    expect(tokenCalls(server)).toHaveLength(2);
    expect(loginBodies(server)).toHaveLength(2);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(0);
  });

  it('허용을 누른 뒤 시간이 지났다고 거절되면 다시 로그인해 같은 허용 화면으로 돌아와 끝낸다', async () => {
    let expired = true;
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-1',
      refuse: (path) => (path === '/consent/confirm' && expired ? [403, RECENT] : null),
    });
    const { navigateTo } = await setup(server);
    await login();
    const allow = () => screen.getByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow()).toBeEnabled());
    fireEvent.click(allow());
    fireEvent.click(await screen.findByRole('link', { name: '다시 로그인하기' }));
    expired = false;
    await login();
    await screen.findByText(CLIENT_NAME);
    await waitFor(() => expect(allow()).toBeEnabled());
    fireEvent.click(allow());
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(confirmCalls(server)).toHaveLength(2);
  });

  it('Google로 로그인하고 돌아왔는데도 거절되면 다시 로그인을 권하지 않고 Claude에서 새로 시작하게 한다', async () => {
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-2',
      refuse: (path) => (path === '/consent/token' ? [403, RECENT] : null),
    });
    await setup(server, '/login/google/complete');
    expect(await screen.findByText('Claude에서 연결을 다시 시작해 주세요')).toBeVisible();
    expect(screen.queryByRole('link', { name: /로그인하/ })).toBeNull();
    expect(tokenCalls(server)).toHaveLength(1);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
  });

  it('409면 다시 로그인을 권하지 않고 Claude에서 새로 시작하게 한다', async () => {
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-1',
      refuse: () => [409, { error: 'CONNECT_RESTART_REQUIRED' }],
    });
    await setup(server);
    await login();
    expect(await screen.findByText('Claude에서 연결을 다시 시작해 주세요')).toBeVisible();
    expect(screen.queryByRole('link', { name: /로그인하/ })).toBeNull();
  });
});

const tooMany = (value?: string) =>
  new Response('{"error":"RATE_LIMITED"}', {
    status: 429,
    headers: value === undefined ? {} : { 'Retry-After': value },
  });

describe('요청 과다와 잠시 안 되는 갱신', () => {
  it.each([
    ['120', '약 2분 뒤'],
    [undefined, '잠시 뒤'],
    ['-1', '잠시 뒤'],
  ])(
    '동의 준비가 429(Retry-After %s)면 %s라고 알리고, 누를 때만 다시 준비한다',
    async (value, when) => {
      const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
      const release = holdPath(server, '/consent/token');
      await setup(server);
      await login();
      release(tooMany(value));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        `요청이 많아 잠시 제한됐어요. ${when} 다시 시도해 주세요.`,
      );
      expect(document.body.textContent).not.toMatch(CONSENT_WARNING);
      expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
      expect(tokenCalls(server)).toHaveLength(1);
      expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(0);
      expect(screen.getByRole('button', { name: '다시 준비하기' })).toBeEnabled();
    },
  );

  it.each([
    ['429', () => tooMany('61'), /약 2분 뒤 다시 시도해 주세요/],
    ['503', () => json(503), /잠시/],
    ['네트워크 실패', () => Promise.reject(new TypeError('synthetic')), /잠시/],
  ])(
    '동의 중 갱신이 %s면 로그아웃하지 않고, 다시 누르면 이어진다',
    async (_name, refresh, copy) => {
      let broken = true;
      const server = makeServer({
        refreshOk: true,
        validBearer: () => 'tok-2',
        refresh: () => (broken ? refresh() : json(200, { accessToken: 'tok-2' })),
      });
      await setup(server);
      await login();
      expect(await screen.findByRole('button', { name: '다시 준비하기' })).toBeEnabled();
      expect(document.body).toHaveTextContent(copy);
      expect(pathCalls(server, DEVAI_AUTH_PATHS.logout)).toHaveLength(0);
      expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
      expect(tokenCalls(server)).toHaveLength(1);
      expect(screen.queryByRole('link', { name: /로그인하/ })).toBeNull();
      broken = false;
      fireEvent.click(screen.getByRole('button', { name: '다시 준비하기' }));
      await waitFor(() => expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled());
    },
  );

  it('갱신이 401이면 로그아웃하고 다시 로그인하게 한다', async () => {
    const server = makeServer({
      refreshOk: false,
      validBearer: () => 'tok-9',
      refresh: () => json(401),
    });
    await setup(server);
    await login();
    await waitFor(() => expect(pathCalls(server, DEVAI_AUTH_PATHS.logout)).toHaveLength(1));
    expect(tokenCalls(server)).toHaveLength(1);
  });

  it('Google 로그인 완료 확인이 429면 실패라고 하지 않고, 누를 때만 다시 확인한다', async () => {
    let limited = true;
    const server = makeServer({
      refreshOk: true,
      validBearer: () => 'tok-2',
      refresh: () => (limited ? tooMany('300') : json(200, { accessToken: 'tok-2' })),
    });
    await setup(server, '/login/google/complete');
    expect(await screen.findByRole('alert')).toHaveTextContent('약 5분 뒤 다시 시도해 주세요');
    expect(screen.queryByText('Google 로그인을 마치지 못했어요')).toBeNull();
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    limited = false;
    fireEvent.click(screen.getByRole('button', { name: '다시 확인하기' }));
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
  });
});

import { resetConnectCodeRecordsForTest } from '@/components/beta/ConnectCodeStep';

describe('Google 로그인의 연결 확인 코드', () => {
  beforeEach(() => {
    resetConnectCodeRecordsForTest();
    sessionStorage.clear();
  });
  const NEEDED = { error: 'RECENT_LOGIN_REQUIRED', reason: 'connect_confirmation_required' };
  const SENT = { maskedEmail: 'a***@example.test', expiresIn: 300, resendAfter: 60 };
  type Reply = [number, unknown];
  // 확인을 마치기 전에는 동의 토큰을 거절한다.
  async function openStep(code: {
    request?: Reply;
    confirm?: Reply;
    validBearer?: () => string;
    rejectRequest?: boolean;
    unauthorizeFirstCodeRequest?: boolean;
    refresh?: () => Response;
  }) {
    const state = { verified: false, request: code.request ?? [200, SENT], confirm: code.confirm };
    const server = makeServer({
      refreshOk: true,
      validBearer: code.validBearer ?? (() => 'tok-1'),
      rejectCodeRequest: code.rejectRequest,
      unauthorizeFirstCodeRequest: code.unauthorizeFirstCodeRequest,
      refresh: code.refresh,
      refuse: (path) => {
        if (path === '/consent/token') return state.verified ? null : [403, NEEDED];
        const reply: Reply =
          path === '/code/request'
            ? (state.request as Reply)
            : path === '/code/confirm'
              ? (state.confirm ?? [200, { verified: true }])
              : [404, {}];
        if ((reply[1] as { verified?: unknown }).verified === true) state.verified = true;
        return path.startsWith('/code/') ? reply : null;
      },
    });
    const { navigateTo } = await setup(server);
    await login();
    // 화면에 들어오면 메일 요청이 자동으로 나간다. 요청이 나갔는지까지 기다린다.
    await waitFor(() => expect(codeCalls(server).length).toBeGreaterThan(0));
    return { server, state, navigateTo };
  }
  const codeCalls = (s: ReturnType<typeof makeServer>) =>
    s.calls.filter((c) => c.path.startsWith('/code/'));
  const enter = (value: string) => {
    fireEvent.change(screen.getByLabelText('확인 코드 6자리'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: '코드 확인하기' }));
  };

  it('들어오면 메일을 한 번 자동으로 보내고, 버튼 없이 코드 입력 칸을 보인다', async () => {
    const { server, navigateTo } = await openStep({});
    expect(codeCalls(server)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '확인 코드 받기' })).toBeNull();
    expect(await screen.findByText(/a\*\*\*@example\.test 주소로 코드를 보냈어요/)).toBeVisible();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeDisabled();
    enter('12');
    expect(screen.getByText('메일로 받은 6자리 숫자를 입력해 주세요.')).toBeVisible();
    expect(codeCalls(server)).toHaveLength(1);
    enter('123456');
    const allow = await screen.findByRole('button', { name: '허용하기' });
    await waitFor(() => expect(allow).toBeEnabled());
    expect(screen.getByText(CLIENT_NAME)).toBeVisible();
    expect(confirmCalls(server)).toHaveLength(0);
    expect(codeCalls(server)).toMatchObject([
      { path: '/code/request', auth: 'Bearer tok-1', credentials: 'omit' },
      { path: '/code/confirm', auth: 'Bearer tok-1', credentials: 'omit' },
    ]);
    expect(codeCalls(server).map((c) => c.body)).toEqual([
      { clientId: 'c1', interactionUid: 'u1' },
      { clientId: 'c1', interactionUid: 'u1', code: '123456' },
    ]);
    expect(tokenCalls(server)).toHaveLength(2);
    fireEvent.click(allow);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
  });

  it('메일 요청의 응답을 못 받으면 보냈다고 하지 않고, 새 코드 받기와 입력 칸을 보인다', async () => {
    const { server } = await openStep({ rejectRequest: true });
    expect(await screen.findByRole('alert')).toHaveTextContent('메일이 왔다면 그 코드를 입력');
    expect(screen.queryByText(/주소로 코드를 보냈어요/)).toBeNull();
    expect(screen.queryByRole('button', { name: '확인 코드 받기' })).toBeNull();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    enter('123456');
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
    expect(codeCalls(server).map((c) => c.path)).toEqual(['/code/request', '/code/confirm']);
  });

  it('새 코드 받기는 사용자가 누를 때만 한 번 더 보낸다', async () => {
    const { server } = await openStep({ rejectRequest: true });
    await screen.findByRole('button', { name: '새 코드 받기' });
    expect(codeCalls(server)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '새 코드 받기' }));
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(codeCalls(server)).toHaveLength(2);
    // 받은 뒤에는 대기 시간이 끝날 때까지 누를 수 없다.
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeDisabled();
  });

  it('메일을 더 보낼 수 없으면 이미 받은 코드를 넣을 수 있고, 저절로 다시 보내지 않는다', async () => {
    const { server, state } = await openStep({ request: [429, { error: 'CODE_LIMITED' }] });
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 받은 코드가 있으면 입력');
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    expect(codeCalls(server)).toHaveLength(1);
    state.request = [200, SENT];
    fireEvent.click(screen.getByRole('button', { name: '새 코드 받기' }));
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(codeCalls(server)).toHaveLength(2);
  });

  it('이미 확인된 요청이면 코드 없이 허용 화면을 보인다', async () => {
    const { server } = await openStep({ request: [200, { verified: true }] });
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
    expect(codeCalls(server)).toHaveLength(1);
  });

  it.each([
    [[403, { error: 'CODE_INVALID' }], /코드가 맞지 않거나 더 이상 쓸 수 없어요/],
    [[429, { error: 'CODE_LIMITED' }], /지금은 코드를 더 받거나 확인할 수 없어요/],
    [[429, { error: 'RATE_LIMITED' }], /요청이 많아 잠시 제한됐어요. 잠시 뒤/],
    [[503, { error: 'unavailable' }], /지금은 처리할 수 없어요/],
    [[200, { ok: true }], /지금은 처리할 수 없어요/],
  ] as [Reply, RegExp][])(
    '코드 확인 실패 %j를 알리고 허용 화면으로 가지 않는다',
    async (confirm, copy) => {
      const { server } = await openStep({ confirm });
      await screen.findByLabelText('확인 코드 6자리');
      enter('123456');
      expect(await screen.findByRole('alert')).toHaveTextContent(copy);
      expect(tokenCalls(server)).toHaveLength(1);
      expect(screen.queryByRole('button', { name: '허용하기' })).toBeNull();
    },
  );

  it.each([
    [[409, { error: 'CONNECT_RESTART_REQUIRED' }], 'Claude에서 연결을 다시 시작해 주세요'],
    [[403, { error: 'RECENT_LOGIN_REQUIRED' }], '다시 로그인해 주세요'],
    [[403, { error: 'DEV_AI_NOT_GRANTED' }], '아직 이용할 수 없어요'],
  ] as [Reply, string][])(
    '더 진행할 수 없는 응답 %j면 그에 맞는 안내로 바꾼다',
    async (request, copy) => {
      const { server } = await openStep({ request });
      expect(await screen.findByText(copy)).toBeVisible();
      expect(screen.queryByRole('button', { name: '확인 코드 받기' })).toBeNull();
      expect(codeCalls(server)).toHaveLength(1);
    },
  );

  it('첫 요청이 401이면 로그인 정보를 한 번 갱신하고 같은 요청을 한 번만 다시 보낸다', async () => {
    const { server, navigateTo } = await openStep({
      unauthorizeFirstCodeRequest: true,
      validBearer: () => 'tok-1',
      refresh: () => json(200, { accessToken: 'tok-1', maskedEmail: 's***@example.test' }),
    });
    expect(await screen.findByText(/a\*\*\*@example\.test 주소로 코드를 보냈어요/)).toBeVisible();
    expect(codeCalls(server).map((c) => c.path)).toEqual(['/code/request', '/code/request']);
    expect(codeCalls(server).map((c) => c.auth)).toEqual(['Bearer tok-1', 'Bearer tok-1']);
    expect(pathCalls(server, DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(navigateTo).toHaveBeenCalledTimes(0);
  });
});
