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
};
const OAUTH = 'https://oauth.example.test';
const CLIENT_NAME = '합성 클라이언트 앱';

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

// 서버 대역: 로그인은 tok-1, refresh는 tok-2를 준다. 동의 API는 현재 유효한 토큰(validBearer)만 받는다.
function makeServer(opts: {
  refreshOk: boolean;
  validBearer: () => string;
  loginTokens?: string[];
  confirmStatus?: () => number;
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
    if (path === DEVAI_AUTH_PATHS.login) {
      const tokens = opts.loginTokens ?? ['tok-1'];
      const token = tokens[Math.min(logins, tokens.length - 1)];
      logins += 1;
      return json(200, { accessToken: token });
    }
    if (path === DEVAI_AUTH_PATHS.refresh) {
      return opts.refreshOk
        ? json(200, { accessToken: 'tok-2' })
        : json(400, { error: 'invalid_grant' });
    }
    if (path === DEVAI_AUTH_PATHS.logout) return json(200);
    if (auth !== `Bearer ${opts.validBearer()}`) return json(401);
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
async function setup(server: ReturnType<typeof makeServer>) {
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
  render(
    <MemoryRouter
      initialEntries={[
        { pathname: '/login', search: `?${new URLSearchParams(ENTRY as Record<string, string>)}` },
      ]}
    >
      <Routes>
        <Route path="/login" element={<LoginPage />} />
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
  expect(screen.getByRole('button', { name: '허용하기' })).toBeDisabled();
}

async function login() {
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic-user' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw' } });
  fireEvent.click(screen.getByRole('button', { name: /로그인/ }));
}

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
    release();
    expect(await screen.findByText(CLIENT_NAME)).toBeVisible();
    expect(screen.getByRole('button', { name: '허용하기' })).toBeEnabled();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(tokenCalls(server)).toBe(1);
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
