// 인증 플래그 켜짐: 로그인 화면 -> 새 클라이언트 Access -> 동의 화면 Bearer, 401 복구(refresh 1회). 모든 값은 합성이다.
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

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

// 서버 대역: 로그인은 tok-1, refresh는 tok-2를 준다. 동의 API는 현재 유효한 토큰(validBearer)만 받는다.
function makeServer(opts: { refreshOk: boolean; validBearer: () => string }) {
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
    if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-1' });
    if (path === DEVAI_AUTH_PATHS.refresh) {
      return opts.refreshOk
        ? json(200, { accessToken: 'tok-2' })
        : json(400, { error: 'invalid_grant' });
    }
    if (path === DEVAI_AUTH_PATHS.logout) return json(200);
    if (auth !== `Bearer ${opts.validBearer()}`) return json(401);
    if (path === '/consent/token') return json(200, { consentToken: 'ct', expiresIn: 60 });
    return json(200, { nonce: NONCE, expiresAt: 1_800_000_000 });
  });
  return { fetchImpl, calls };
}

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
              request={{ appName: '합성 앱', permissions: ['synthetic-read'] }}
              submitTarget={null}
              consentTargets={TARGETS}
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

async function loginAndAllow() {
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic-user' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw' } });
  fireEvent.click(screen.getByRole('button', { name: /로그인/ }));
  const allow = await screen.findByRole('button', { name: '허용하기' });
  return allow;
}

describe('플래그 켜짐: 로그인 -> 동의 Bearer', () => {
  it('새 클라이언트로 로그인하고 그 Access를 동의 호출 Bearer로 쓰며 기존 보관소는 비어 있다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    const { navigateTo, session } = await setup(server);
    const allow = await loginAndAllow();
    expect(session.getAccessToken()).toBeNull();
    fireEvent.click(allow);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    const consentCalls = server.calls.filter((c) => c.path.startsWith('/consent/'));
    expect(consentCalls).toHaveLength(2);
    for (const c of consentCalls) expect(c.auth).toBe('Bearer tok-1');
    const login = server.calls.find((c) => c.path === DEVAI_AUTH_PATHS.login);
    expect(login?.credentials).toBe('include');
  });

  it('쿼리로 받은 scope를 G4 발급 본문과 G2 확정 본문에 그대로 싣는다(계약 §10.2 #116)', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'tok-1' });
    const { navigateTo } = await setup(server);
    fireEvent.click(await loginAndAllow());
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    const token = server.calls.find((c) => c.path === '/consent/token');
    const confirm = server.calls.find((c) => c.path === '/consent/confirm');
    expect(token?.body).toEqual({ clientId: 'c1', interactionUid: 'u1', scope: SCOPE });
    expect(confirm?.body).toEqual({
      clientId: 'c1',
      interactionUid: 'u1',
      bindingHash: 'f'.repeat(64),
      consentToken: 'ct',
      scope: SCOPE,
    });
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

  it('동의 호출이 401이면 refresh 1회 뒤 새 토큰으로 1회만 다시 시도해 성공한다', async () => {
    let valid = 'tok-1';
    const server = makeServer({ refreshOk: true, validBearer: () => valid });
    const { navigateTo } = await setup(server);
    const allow = await loginAndAllow();
    valid = 'tok-2'; // 서버가 tok-1을 만료시켰다고 본다.
    fireEvent.click(allow);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledTimes(1));
    expect(server.calls.filter((c) => c.path === DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    const tokenCalls = server.calls.filter((c) => c.path === '/consent/token');
    expect(tokenCalls.map((c) => c.auth)).toEqual(['Bearer tok-1', 'Bearer tok-2']);
  });

  it('refresh가 실패하면 로그아웃 상태가 되고 로그인 안내를 보이며 동의 호출을 반복하지 않는다', async () => {
    const server = makeServer({ refreshOk: false, validBearer: () => 'never' });
    const { navigateTo } = await setup(server);
    const allow = await loginAndAllow();
    fireEvent.click(allow);
    expect(await screen.findByRole('link', { name: '로그인하러 가기' })).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();
    expect(server.calls.filter((c) => c.path === DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(server.calls.filter((c) => c.path === '/consent/token')).toHaveLength(1);
    const { defaultBearerProvider } = await import('@/lib/beta-api/bearer');
    expect(defaultBearerProvider()).toBeNull();
  });

  it('refresh 성공 뒤 재시도도 401이면 동의 호출 2회, 서버 로그아웃 1회, Bearer와 기존 보관소 모두 null이다', async () => {
    const server = makeServer({ refreshOk: true, validBearer: () => 'never' });
    const { navigateTo, session } = await setup(server);
    session.setAccessToken('legacy-leftover');
    const allow = await loginAndAllow();
    fireEvent.click(allow);
    expect(await screen.findByRole('link', { name: '로그인하러 가기' })).toBeInTheDocument();
    expect(navigateTo).not.toHaveBeenCalled();
    expect(server.calls.filter((c) => c.path === '/consent/token')).toHaveLength(2);
    expect(server.calls.filter((c) => c.path === '/consent/confirm')).toHaveLength(0);
    expect(server.calls.filter((c) => c.path === DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(server.calls.filter((c) => c.path === DEVAI_AUTH_PATHS.logout)).toHaveLength(1);
    const { defaultBearerProvider } = await import('@/lib/beta-api/bearer');
    expect(defaultBearerProvider()).toBeNull();
    expect(session.getAccessToken()).toBeNull();
  });
});
