import { DEVAI_AUTH_ENABLED, DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// 모든 값은 합성 데이터다. 실제 네트워크 요청은 나가지 않는다.
const ORIGIN = APPROVED_BETA_API_ORIGIN;
const TOKEN_A = 'synthetic-access-a';
const TOKEN_B = 'synthetic-access-b';

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

const AGREEMENT = {
  ageConfirmed: true,
  termsAgreed: true,
  termsVersion: '1.0',
  privacyNoticeVersion: '1.0',
};

function make(fetchImpl: typeof fetch, enabled = true) {
  return createDevAiAuthClient({
    origin: ORIGIN,
    enabled,
    signupOpen: true,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl,
  });
}

const urlOf = (call: unknown[]) => String(call[0]);
const initOf = (call: unknown[]) => call[1] as RequestInit;

describe('devai auth client: 기본 상태와 가용성', () => {
  it('기능 플래그 기본값은 켜짐이다(RPL-446, 2026-12-18 Owner 승인)', () => {
    expect(DEVAI_AUTH_ENABLED).toBe(true);
  });

  it('꺼져 있으면 fetch를 부르지 않고 unavailable을 돌려준다', async () => {
    const fetchImpl = vi.fn();
    const client = make(fetchImpl as unknown as typeof fetch, false);
    expect(client.isAvailable()).toBe(false);
    expect(await client.login({ loginId: 'synthetic', password: 'pw' })).toEqual({
      kind: 'unavailable',
    });
    expect(
      await client.signup({ loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT }),
    ).toEqual({
      kind: 'unavailable',
    });
    expect(await client.logout()).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('가입이 닫힌 빌드는 가입 요청만 만들지 않고, 로그인과 이메일 인증은 보낸다', async () => {
    for (const signupOpen of [false, undefined]) {
      const fetchImpl = vi.fn(async () => json(200, { accessToken: TOKEN_A }));
      const client = createDevAiAuthClient({
        origin: ORIGIN,
        enabled: true,
        signupOpen,
        paths: DEVAI_AUTH_PATHS,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      expect(
        await client.signup({ loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT }),
      ).toEqual({ kind: 'unavailable' });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect((await client.login({ loginId: 'a', password: 'p' })).kind).toBe('ok');
      expect((await client.requestEmailVerification('a')).kind).toBe('ok');
      expect(fetchImpl).toHaveBeenCalledTimes(2);
    }
  });

  it('승인 Origin이 아니면 켜져 있어도 호출하지 않는다', async () => {
    const fetchImpl = vi.fn();
    const client = createDevAiAuthClient({
      origin: 'https://evil.example.test',
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await client.login({ loginId: 'a', password: 'p' })).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('devai auth client: 로그인과 메모리 보관', () => {
  it('로그인 성공 시 Access를 메모리에만 두고 Web Storage·쿠키에 쓰지 않는다', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const cookieSet = vi.spyOn(document, 'cookie', 'set');
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { accessToken: TOKEN_A }));
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.login({ loginId: 'synthetic', password: 'pw' })).toEqual({ kind: 'ok' });
    expect(client.getStatus()).toBe('signed_in');
    expect(setItem).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    setItem.mockRestore();
    cookieSet.mockRestore();
  });

  it('새 클라이언트(새로고침)는 로그아웃 상태로 시작한다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { accessToken: TOKEN_A }));
    await make(fetchImpl as unknown as typeof fetch).login({ loginId: 'a', password: 'p' });
    expect(make(vi.fn() as unknown as typeof fetch).getStatus()).toBe('signed_out');
  });

  it('성공 응답이어도 토큰이 없으면 성공으로 보이지 않는다', async () => {
    const client = make(vi.fn().mockResolvedValue(json(200, {})) as unknown as typeof fetch);
    expect(await client.login({ loginId: 'a', password: 'p' })).toEqual({
      kind: 'error',
      reason: 'malformed',
    });
    expect(client.getStatus()).toBe('signed_out');
  });

  it('401·403(자격 없음)·503·네트워크 오류를 구분하고 로그아웃 상태를 유지한다', async () => {
    const cases: [() => Promise<Response>, string][] = [
      [async () => json(401), 'unauthenticated'],
      [async () => json(403, { error: 'DEV_AI_NOT_GRANTED' }), 'not_granted'],
      [async () => json(403, { error: 'CSRF_INVALID' }), 'forbidden'],
      [async () => json(503), 'temporarily_unavailable'],
      [async () => json(500), 'failed'],
      [
        async () => {
          throw new TypeError('network');
        },
        'network',
      ],
    ];
    for (const [impl, reason] of cases) {
      const client = make(vi.fn(impl) as unknown as typeof fetch);
      expect(await client.login({ loginId: 'a', password: 'p' })).toEqual({
        kind: 'error',
        reason,
      });
      expect(client.getStatus()).toBe('signed_out');
    }
  });
});

describe('devai auth client: 가입·이메일 인증은 거절을 성공으로 보이지 않는다', () => {
  it('2xx만 ok이고 409는 더 이상 특별 취급하지 않는다(failed)', async () => {
    const ok = make(vi.fn().mockResolvedValue(json(201)) as unknown as typeof fetch);
    expect(
      await ok.signup({ loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT }),
    ).toEqual({
      kind: 'ok',
    });
    const dup = make(vi.fn().mockResolvedValue(json(409)) as unknown as typeof fetch);
    expect(
      await dup.signup({ loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT }),
    ).toEqual({
      kind: 'error',
      reason: 'failed',
    });
    const bad = make(vi.fn().mockResolvedValue(json(400)) as unknown as typeof fetch);
    expect(await bad.confirmEmailVerification({ loginId: 'a', code: 'x' })).toEqual({
      kind: 'error',
      reason: 'invalid_input',
    });
  });
});

describe('devai auth client: credentials 사용 범위', () => {
  it('세션 경로(login·refresh·logout)만 include, 가입·이메일 인증은 omit이다', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(async (url: string) =>
        String(url).endsWith(DEVAI_AUTH_PATHS.login) ||
        String(url).endsWith(DEVAI_AUTH_PATHS.refresh)
          ? json(200, { accessToken: TOKEN_A })
          : json(200),
      );
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.signup({ loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT });
    await client.requestEmailVerification('a');
    await client.confirmEmailVerification({ loginId: 'a', code: 'c' });
    await client.login({ loginId: 'a', password: 'p' });
    // 401 → refresh 경로를 태워 refresh 요청도 확인한다.
    fetchImpl.mockImplementationOnce(async () => json(401));
    fetchImpl.mockImplementationOnce(async () => json(200, { accessToken: TOKEN_B }));
    await client.authorizedPost('/api/v1/dev-ai/synthetic', { x: 1 });
    await client.logout();

    const byPath = new Map<string, string>();
    for (const call of fetchImpl.mock.calls) {
      byPath.set(urlOf(call).replace(ORIGIN, ''), String(initOf(call).credentials));
    }
    expect(byPath.get(DEVAI_AUTH_PATHS.signup)).toBe('omit');
    expect(byPath.get(DEVAI_AUTH_PATHS.emailVerificationRequest)).toBe('omit');
    expect(byPath.get(DEVAI_AUTH_PATHS.emailVerificationConfirm)).toBe('omit');
    expect(byPath.get(DEVAI_AUTH_PATHS.login)).toBe('include');
    expect(byPath.get(DEVAI_AUTH_PATHS.refresh)).toBe('include');
    expect(byPath.get(DEVAI_AUTH_PATHS.logout)).toBe('include');
    expect(byPath.get('/api/v1/dev-ai/synthetic')).toBe('omit');
  });

  it('모든 요청은 승인 Origin 아래로만 나가고 Authorization은 보호 요청에만 붙는다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { accessToken: TOKEN_A }));
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    await client.authorizedPost('/api/v1/dev-ai/synthetic');
    expect(await client.authorizedPost('//evil.example.test/x')).toBeNull();
    expect(await client.authorizedPost('https://evil.example.test/x')).toBeNull();
    for (const call of fetchImpl.mock.calls) expect(urlOf(call).startsWith(ORIGIN)).toBe(true);
    const loginInit = initOf(fetchImpl.mock.calls[0]);
    expect((loginInit.headers as Record<string, string>).Authorization).toBeUndefined();
    const protectedInit = initOf(fetchImpl.mock.calls[1]);
    expect((protectedInit.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TOKEN_A}`,
    );
  });
});

describe('devai auth client: 401 refresh', () => {
  it('401이면 refresh 1회 뒤 새 토큰으로 1회만 재시도한다', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const path = String(url).replace(ORIGIN, '');
      const auth = (init.headers as Record<string, string>).Authorization;
      seen.push(`${path}|${auth ?? ''}`);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: TOKEN_A });
      if (path === DEVAI_AUTH_PATHS.refresh) return json(200, { accessToken: TOKEN_B });
      return auth === `Bearer ${TOKEN_B}` ? json(200) : json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const res = await client.authorizedPost('/api/v1/dev-ai/synthetic');
    expect(res?.status).toBe(200);
    expect(seen).toEqual([
      `${DEVAI_AUTH_PATHS.login}|`,
      `/api/v1/dev-ai/synthetic|Bearer ${TOKEN_A}`,
      `${DEVAI_AUTH_PATHS.refresh}|`,
      `/api/v1/dev-ai/synthetic|Bearer ${TOKEN_B}`,
    ]);
  });

  it('재시도도 401이면 더 반복하지 않는다(refresh 1회, 요청 2회)', async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = String(url).replace(ORIGIN, '');
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: TOKEN_A });
      if (path === DEVAI_AUTH_PATHS.refresh) return json(200, { accessToken: TOKEN_B });
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const res = await client.authorizedPost('/api/v1/dev-ai/synthetic');
    expect(res?.status).toBe(401);
    const paths = fetchImpl.mock.calls.map((c) => urlOf(c).replace(ORIGIN, ''));
    expect(paths.filter((p) => p === DEVAI_AUTH_PATHS.refresh)).toHaveLength(1);
    expect(paths.filter((p) => p === '/api/v1/dev-ai/synthetic')).toHaveLength(2);
  });

  it('동시 401 요청 여러 개도 refresh는 한 번만 보낸다', async () => {
    let releaseRefresh: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      releaseRefresh = resolve;
    });
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const path = String(url).replace(ORIGIN, '');
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: TOKEN_A });
      if (path === DEVAI_AUTH_PATHS.refresh) {
        await gate;
        return json(200, { accessToken: TOKEN_B });
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === `Bearer ${TOKEN_B}` ? json(200) : json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = Promise.all([
      client.authorizedPost('/api/v1/dev-ai/one'),
      client.authorizedPost('/api/v1/dev-ai/two'),
      client.authorizedPost('/api/v1/dev-ai/three'),
    ]);
    await vi.waitFor(() => {
      const refreshCalls = fetchImpl.mock.calls.filter((c) =>
        urlOf(c).endsWith(DEVAI_AUTH_PATHS.refresh),
      );
      expect(refreshCalls).toHaveLength(1);
    });
    releaseRefresh?.();
    const results = await pending;
    expect(results.map((r) => r?.status)).toEqual([200, 200, 200]);
    const refreshCalls = fetchImpl.mock.calls.filter((c) =>
      urlOf(c).endsWith(DEVAI_AUTH_PATHS.refresh),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it('refresh가 실패하면 Access를 버리고 로그아웃 상태가 되며 요청을 다시 보내지 않는다', async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = String(url).replace(ORIGIN, '');
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: TOKEN_A });
      if (path === DEVAI_AUTH_PATHS.refresh) return json(400, { error: 'invalid_grant' });
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    const seen: string[] = [];
    client.subscribe((s) => seen.push(s));
    await client.login({ loginId: 'a', password: 'p' });
    expect(await client.authorizedPost('/api/v1/dev-ai/synthetic')).toBeNull();
    expect(client.getStatus()).toBe('signed_out');
    expect(seen).toEqual(['signed_in', 'signed_out']);
    const protectedCalls = fetchImpl.mock.calls.filter((c) =>
      urlOf(c).endsWith('/api/v1/dev-ai/synthetic'),
    );
    expect(protectedCalls).toHaveLength(1);
    // 로그아웃 상태에서는 보호 요청 자체를 보내지 않는다.
    expect(await client.authorizedPost('/api/v1/dev-ai/synthetic')).toBeNull();
    expect(
      fetchImpl.mock.calls.filter((c) => urlOf(c).endsWith('/api/v1/dev-ai/synthetic')),
    ).toHaveLength(1);
  });

  // 서버가 인증을 거부한 때만 로그아웃이다. 어느 경우든 refresh는 한 번만 보내고 원 요청을 되풀이하지 않는다.
  const limited = (value?: string) =>
    new Response('{"error":"RATE_LIMITED"}', {
      status: 429,
      headers: value === undefined ? {} : { 'Retry-After': value },
    });
  it.each([
    ['429 값 있음', () => limited('61'), 'signed_in', { reason: 'rate_limited', retryAfter: 61 }],
    ['429 값 없음', () => limited(), 'signed_in', { reason: 'rate_limited' }],
    ['429 이상값', () => limited('soon'), 'signed_in', { reason: 'rate_limited' }],
    ['503', () => json(503), 'signed_in', { reason: 'temporarily_unavailable' }],
    ['500', () => json(500), 'signed_in', { reason: 'failed' }],
    ['네트워크 실패', () => Promise.reject(new TypeError('x')), 'signed_in', { reason: 'network' }],
    ['400', () => json(400, { error: 'invalid_grant' }), 'signed_out', null],
    ['401', () => json(401), 'signed_out', null],
    ['403', () => json(403), 'signed_out', null],
  ] as const)('refresh 응답 %s이면 상태는 %s', async (_name, respond, status, issue) => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      const path = String(url).replace(ORIGIN, '');
      calls.push(path);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: TOKEN_A });
      if (path === DEVAI_AUTH_PATHS.refresh) return respond();
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    expect(await client.authorizedPost('/api/v1/dev-ai/synthetic')).toBeNull();
    expect(client.getStatus()).toBe(status);
    expect(client.getRefreshIssue()).toEqual(issue === null ? null : { kind: 'error', ...issue });
    expect(calls).toEqual([
      DEVAI_AUTH_PATHS.login,
      '/api/v1/dev-ai/synthetic',
      DEVAI_AUTH_PATHS.refresh,
    ]);
    // 로그아웃하면 예전 실패를 남기지 않는다.
    await client.logout();
    expect(client.getStatus()).toBe('signed_out');
    expect(client.getRefreshIssue()).toBeNull();
  });
});

describe('devai auth client: 로그아웃', () => {
  it('서버 호출이 실패해도 로컬 Access는 버린다', async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(async (url: string) =>
        String(url).endsWith(DEVAI_AUTH_PATHS.logout)
          ? json(503)
          : json(200, { accessToken: TOKEN_A }),
      );
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    expect(await client.logout()).toEqual({ kind: 'error', reason: 'temporarily_unavailable' });
    expect(client.getStatus()).toBe('signed_out');
    expect(await client.authorizedPost('/api/v1/dev-ai/synthetic')).toBeNull();
  });
});

describe('devai auth client: 이메일 인증 본문은 loginId 계약을 따른다', () => {
  it('재발급은 {loginId}만, 확인은 {loginId, code}만 보내고 email 필드는 없다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(202));
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.requestEmailVerification('user01')).toEqual({ kind: 'ok' });
    expect(await client.confirmEmailVerification({ loginId: 'user01', code: '123456' })).toEqual({
      kind: 'ok',
    });
    const [requestCall, confirmCall] = fetchImpl.mock.calls;
    expect(JSON.parse(String(initOf(requestCall).body))).toEqual({ loginId: 'user01' });
    expect(JSON.parse(String(initOf(confirmCall).body))).toEqual({
      loginId: 'user01',
      code: '123456',
    });
  });
});

describe('devai auth client: 새 서버 계약의 요청과 응답', () => {
  const bodyOf = (fetchImpl: ReturnType<typeof vi.fn>, index = 0) =>
    JSON.parse(String((fetchImpl.mock.calls[index]![1] as RequestInit).body)) as unknown;
  const resetClient = (fetchImpl: typeof fetch, open = true) =>
    createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      passwordResetOpen: open,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl,
    });
  const RESET = { email: 'a@example.test', code: '123456', newPassword: 'synthetic-new-1' };

  it('가입은 정한 여섯 필드만 보내고 확인 누락·바뀐 약관을 구분한다', async () => {
    const input = { loginId: 'a', email: 'a@example.test', password: 'p', ...AGREEMENT };
    for (const [status, error, reason] of [
      [400, 'SIGNUP_CONSENT_REQUIRED', 'consent_required'],
      [400, 'INVALID_REQUEST', 'invalid_input'],
      [409, 'TERMS_CHANGED', 'terms_changed'],
      [409, 'OTHER', 'failed'],
      [503, 'temporarily_unavailable', 'temporarily_unavailable'],
    ] as const) {
      const fetchImpl = vi.fn().mockResolvedValue(json(status, { error }));
      expect(await make(fetchImpl as unknown as typeof fetch).signup(input)).toEqual({
        kind: 'error',
        reason,
      });
      expect(bodyOf(fetchImpl)).toEqual(input);
    }
  });

  it('로그인은 연결 요청에서 온 경우에만 interactionUid를 보낸다', async () => {
    const fetchImpl = vi.fn(async () => json(200, { accessToken: TOKEN_A }));
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    await client.login({ loginId: 'a', password: 'p', interactionUid: 'uid-1' });
    expect(bodyOf(fetchImpl, 0)).toEqual({ loginId: 'a', password: 'p' });
    expect(bodyOf(fetchImpl, 1)).toEqual({ loginId: 'a', password: 'p', interactionUid: 'uid-1' });
  });

  it('재설정이 닫힌 빌드는 요청을 만들지 않는다', async () => {
    const fetchImpl = vi.fn();
    const client = resetClient(fetchImpl as unknown as typeof fetch, false);
    expect(await client.requestPasswordReset(RESET.email)).toEqual({ kind: 'unavailable' });
    expect(await client.confirmPasswordReset(RESET)).toEqual({ kind: 'unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('재설정 요청과 확인은 쿠키 없이 정한 필드만 보내고, 성공하면 이 화면의 로그인도 버린다', async () => {
    const replies = [
      json(200, { accessToken: TOKEN_A }),
      json(202, { status: 'accepted' }),
      json(200, { status: 'password_changed', loginAvailableAfter: 11 }),
    ];
    const fetchImpl = vi.fn(async () => replies.shift()!);
    const client = resetClient(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    expect(await client.requestPasswordReset(RESET.email)).toEqual({ kind: 'ok' });
    expect(await client.confirmPasswordReset(RESET)).toEqual({
      kind: 'ok',
      loginAvailableAfter: 11,
    });
    expect(client.getStatus()).toBe('signed_out');
    expect(bodyOf(fetchImpl, 1)).toEqual({ email: RESET.email });
    expect(bodyOf(fetchImpl, 2)).toEqual(RESET);
    for (const index of [1, 2]) {
      const [url, init] = fetchImpl.mock.calls[index] as unknown as [string, RequestInit];
      expect(init.credentials).toBe('omit');
      expect(url).not.toMatch(/123456|example\.test|synthetic/);
    }
  });

  it('재설정 확인의 거절과 알 수 없는 응답을 성공으로 보지 않는다', async () => {
    for (const [status, body, reason] of [
      [400, { error: 'INVALID_REQUEST' }, 'invalid_input'],
      [403, { error: 'CODE_INVALID' }, 'code_invalid'],
      [403, { error: 'CSRF_INVALID' }, 'forbidden'],
      [404, {}, 'failed'],
      [429, { error: 'RATE_LIMITED' }, 'rate_limited'],
      [503, {}, 'temporarily_unavailable'],
      [200, {}, 'malformed'],
      [200, { status: 'password_changed', loginAvailableAfter: '11' }, 'malformed'],
      [200, { status: 'password_changed', loginAvailableAfter: -1 }, 'malformed'],
      [200, { status: 'password_changed', loginAvailableAfter: 86400 }, 'malformed'],
      [202, { status: 'password_changed', loginAvailableAfter: 11 }, 'failed'],
    ] as const) {
      const client = resetClient(
        vi.fn().mockResolvedValue(json(status, body)) as unknown as typeof fetch,
      );
      expect(await client.confirmPasswordReset(RESET)).toEqual({ kind: 'error', reason });
    }
  });
});

describe('devai auth client: Google 가입 확인', () => {
  const VIEW = {
    kind: 'signup',
    maskedEmail: 'a***@example.test',
    termsVersion: '1.0',
    ageRequired: true,
    expiresIn: 600,
  };
  const ENTRY = {
    clientId: 'c1',
    interactionUid: 'u1',
    bindingHash: 'f'.repeat(64),
    scope: 'dev-ai.read',
  };
  const INPUT = { ageConfirmed: true, termsAgreed: true, termsVersion: '1.0' };
  function google(replies: Response[], googleOpen = true) {
    const fetchImpl = vi.fn(async () => replies.shift()!);
    const client = createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      googleOpen,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const call = (i: number) => fetchImpl.mock.calls[i] as unknown as [string, RequestInit];
    return { client, fetchImpl, call };
  }

  it('Google이 꺼진 빌드는 요청을 만들지 않는다', async () => {
    const { client, fetchImpl } = google([], false);
    expect(await client.getGoogleSignup()).toEqual({ kind: 'unavailable' });
    expect(await client.confirmGoogleSignup(INPUT)).toEqual({ kind: 'unavailable' });
    expect(await client.getGoogleDisconnectAccess()).toEqual({ kind: 'unavailable' });
    expect(await client.restoreSessionFor('a***@example.test')).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('조회는 본문 없는 GET이고, 형식이 다르면 계정을 보여 주지 않는다', async () => {
    const { client, call } = google([json(200, VIEW), json(200, { ...VIEW, maskedEmail: '' })]);
    expect(await client.getGoogleSignup()).toEqual({ kind: 'ok', view: VIEW });
    expect(call(0)[1]).toMatchObject({ method: 'GET', credentials: 'include' });
    expect(call(0)[1].body).toBeUndefined();
    expect(await client.getGoogleSignup()).toEqual({ kind: 'error', reason: 'malformed' });
  });

  it('확정하면 로그인되고, 연결 중이었으면 검사를 통과한 진입값만 돌려준다', async () => {
    const { client, call } = google([
      json(200, { accessToken: TOKEN_A, entry: { ...ENTRY, extra: 'x' } }),
      json(200, { accessToken: TOKEN_A, entry: { ...ENTRY, bindingHash: 'nope' } }),
    ]);
    expect(await client.confirmGoogleSignup(INPUT)).toEqual({ kind: 'ok', entry: ENTRY });
    expect(client.getStatus()).toBe('signed_in');
    expect(JSON.parse(String(call(0)[1].body))).toEqual(INPUT);
    expect(call(0)[1].credentials).toBe('include');
    // 나이 확인 기록이 있는 재동의에서는 그 필드를 보내지 않는다.
    expect(await client.confirmGoogleSignup({ termsAgreed: true, termsVersion: '1.0' })).toEqual({
      kind: 'ok',
    });
    expect(JSON.parse(String(call(1)[1].body))).toEqual({ termsAgreed: true, termsVersion: '1.0' });
  });

  it('거절을 서로 구분하고 로그인된 것으로 보지 않는다', async () => {
    for (const [status, error, reason] of [
      [400, 'INVALID_REQUEST', 'invalid_input'],
      [400, 'SIGNUP_CONSENT_REQUIRED', 'consent_required'],
      [403, 'CSRF_INVALID', 'forbidden'],
      [403, 'not_granted', 'not_granted'],
      [409, 'TERMS_CHANGED', 'terms_changed'],
      [409, 'email_in_use', 'email_in_use'],
      [409, 'general_error', 'failed'],
      [410, 'SIGNUP_EXPIRED', 'expired'],
      [429, 'RATE_LIMITED', 'rate_limited'],
      [503, 'temporarily_unavailable', 'temporarily_unavailable'],
      [500, 'GENERAL_FAILURE', 'failed'],
    ] as const) {
      const { client } = google([json(status, { error })]);
      expect(await client.confirmGoogleSignup(INPUT)).toEqual({ kind: 'error', reason });
      expect(client.getStatus()).toBe('signed_out');
    }
  });

  it('이미 처리된 확인은 가린 이메일이 같은 로그인일 때만 끝난 것으로 본다', async () => {
    for (const [body, ok] of [
      [{ accessToken: TOKEN_A, maskedEmail: VIEW.maskedEmail }, true],
      [{ accessToken: TOKEN_A, maskedEmail: 'b***@example.test' }, false],
      [{ accessToken: TOKEN_A }, false],
      [{ maskedEmail: VIEW.maskedEmail }, false],
    ] as const) {
      const { client, fetchImpl } = google([json(200, body)]);
      expect(await client.restoreSessionFor(VIEW.maskedEmail)).toBe(ok);
      expect(client.getStatus()).toBe(ok ? 'signed_in' : 'signed_out');
      expect(client.getAccessToken()).toBe(ok ? TOKEN_A : null);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    }
  });

  it('계정 표시는 그 계정을 확인한 토큰에만 붙는다', async () => {
    const { client } = google([
      json(200, { accessToken: TOKEN_A }),
      json(200, { accessToken: TOKEN_B, maskedEmail: 'b***@example.test' }),
      json(200, { accessToken: TOKEN_A }),
      json(200, { accessToken: TOKEN_B }),
      json(200, {}),
    ]);
    await client.login({ loginId: 'Synthetic01', password: 'synthetic-pw' });
    expect(client.getAccountLabel(TOKEN_A)).toBe('synt****');
    expect(client.getAccountLabel(TOKEN_B)).toBeNull();
    await client.refreshSession();
    expect(client.getAccountLabel(TOKEN_A)).toBeNull();
    expect(client.getAccountLabel(TOKEN_B)).toBe('b***@example.test');
    // 이메일이 없는 갱신과 Google 가입 확정은 어느 계정인지 알려 주지 않는다.
    await client.refreshSession();
    expect(client.getAccountLabel(TOKEN_A)).toBeNull();
    await client.confirmGoogleSignup(INPUT);
    expect(client.getAccountLabel(TOKEN_B)).toBeNull();
    await client.logout();
    expect(client.getAccountLabel(TOKEN_B)).toBeNull();
  });

  // 합성 토큰. 서명은 없고 계정 식별값만 있다.
  const tokenOf = (sub: string, jti: string) =>
    ['h', btoa(JSON.stringify({ sub, jti })).replace(/=+$/, ''), 's'].join('.');
  const A1 = tokenOf('account-a', '1');
  const A2 = tokenOf('account-a', '2');
  const B1 = tokenOf('account-b', '1');

  it('갱신한 토큰이 같은 계정일 때만 가린 아이디를 이어 쓴다', async () => {
    for (const [next, label] of [
      [A2, 'synt****'],
      [B1, null],
      [TOKEN_B, null],
    ] as const) {
      const { client } = google([json(200, { accessToken: A1 }), json(200, { accessToken: next })]);
      await client.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
      expect(await client.refreshSession()).toBe(true);
      expect(client.getAccessToken()).toBe(next);
      expect(client.getAccountLabel(next)).toBe(label);
    }
  });

  it('이메일로 로그인해도 허용 화면에 가린 이메일을 보이고, 같은 계정 갱신은 이어 쓰며 다른 계정은 비운다', async () => {
    for (const [next, label] of [
      [A2, 'p***@example.test'],
      [B1, null],
    ] as const) {
      const { client } = google([json(200, { accessToken: A1 }), json(200, { accessToken: next })]);
      await client.login({ loginId: 'person@example.test', password: 'synthetic-pw' });
      expect(client.getAccountLabel(A1)).toBe('p***@example.test');
      expect(await client.refreshSession()).toBe(true);
      expect(client.getAccessToken()).toBe(next);
      expect(client.getAccountLabel(next)).toBe(label);
    }
  });
  it('Google 가입 확정 뒤 가린 이메일을 한 번만 받아 온다', async () => {
    const { client, fetchImpl, call } = google([
      json(200, { accessToken: A1 }),
      json(200, { accessToken: A2, maskedEmail: 'a***@example.test' }),
    ]);
    await client.confirmGoogleSignup(INPUT);
    await Promise.all([client.loadGoogleAccount(), client.loadGoogleAccount()]);
    await client.loadGoogleAccount();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(call(1)[0]).toBe(`${ORIGIN}${DEVAI_AUTH_PATHS.refresh}`);
    expect(client.getAccessToken()).toBe(A2);
    expect(client.getAccountLabel(A2)).toBe('a***@example.test');
  });

  it.each([
    ['다른 계정', () => json(200, { accessToken: B1, maskedEmail: 'b***@example.test' })],
    ['인증 거부', () => json(400, { error: 'invalid_grant' })],
    ['요청 과다', () => json(429, {})],
    ['서버 장애', () => json(503, {})],
    ['깨진 응답', () => json(200, {})],
  ])('계정을 받아 오지 못하면(%s) 로그인은 그대로 두고 표시만 비운다', async (_name, reply) => {
    const { client } = google([json(200, { accessToken: A1 }), reply()]);
    await client.confirmGoogleSignup(INPUT);
    await client.loadGoogleAccount();
    expect(client.getStatus()).toBe('signed_in');
    expect(client.getAccessToken()).toBe(A1);
    expect(client.getAccountLabel(A1)).toBeNull();
  });

  it('계정을 받아 오는 동안의 갱신은 같은 요청을 기다리고, 로그아웃하면 결과를 버린다', async () => {
    const replies = [json(200, { accessToken: A1 })];
    const { client, fetchImpl } = google(replies);
    await client.confirmGoogleSignup(INPUT);
    let release!: (res: Response) => void;
    fetchImpl.mockImplementationOnce(() => new Promise<Response>((resolve) => (release = resolve)));
    const loading = client.loadGoogleAccount();
    const waiting = client.refreshSession();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    replies.push(json(200, {}));
    const leaving = client.logout();
    release(json(200, { accessToken: A2, maskedEmail: 'a***@example.test' }));
    await Promise.all([loading, waiting, leaving]);
    expect(await waiting).toBe(false);
    expect(client.getStatus()).toBe('signed_out');
    expect(client.getAccountLabel(A2)).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('표시할 계정이 있거나 로그인하지 않았거나 Google이 꺼져 있으면 요청하지 않는다', async () => {
    const signedIn = google([json(200, { accessToken: A1 })]);
    await signedIn.client.login({ loginId: 'synthetic01', password: 'synthetic-pw' });
    await signedIn.client.loadGoogleAccount();
    expect(signedIn.fetchImpl).toHaveBeenCalledTimes(1);
    for (const open of [true, false]) {
      const { client, fetchImpl } = google([], open);
      await client.loadGoogleAccount();
      expect(fetchImpl).not.toHaveBeenCalled();
    }
  });

  it('해제 전용 토큰은 로그인 상태로 저장하지 않는다', async () => {
    const { client, call } = google([json(200, { accessToken: TOKEN_A })]);
    expect(await client.getGoogleDisconnectAccess()).toEqual({ kind: 'ok', accessToken: TOKEN_A });
    expect(client.getStatus()).toBe('signed_out');
    expect(call(0)[1]).toMatchObject({ method: 'POST', body: '{}', credentials: 'include' });
  });
});

describe('이메일 가입 호출(RPL-673)', () => {
  const MARKER_VALUE = 'synthetic-marker-0123456789';
  const BODY = {
    email: 'person@example.test',
    password: 'synthetic-pw-123',
    ageConfirmed: true,
    termsAgreed: true,
    termsVersion: '1.0',
    privacyNoticeVersion: '1.0',
  };

  it('아이디를 보내지 않고, 201과 표식 원문을 받으면 성공이다', async () => {
    const fetchImpl = vi.fn(async () =>
      json(201, { status: 'verification_required', signupMarker: MARKER_VALUE }),
    );
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.signupByEmail(BODY)).toEqual({ kind: 'ok', signupMarker: MARKER_VALUE });
    const sent = JSON.parse(String(initOf(fetchImpl.mock.calls[0] as unknown[]).body));
    expect(sent).not.toHaveProperty('loginId');
    expect(sent.email).toBe('person@example.test');
  });

  it('201이라도 표식이 없거나 형식이 다르면 성공으로 보지 않는다', async () => {
    for (const body of [{ status: 'verification_required' }, { signupMarker: 'short' }, null]) {
      const client = make((async () => json(201, body)) as unknown as typeof fetch);
      expect(await client.signupByEmail(BODY)).toEqual({ kind: 'error', reason: 'malformed' });
    }
  });

  it('인증번호 요청과 확인은 표식과 이메일을 함께 보내고, 확인 거절은 invalid_input이다', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(202))
      .mockResolvedValueOnce(json(400, { error: 'INVALID' }));
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.requestSignupCode('person@example.test', MARKER_VALUE)).toEqual({
      kind: 'ok',
    });
    expect(JSON.parse(String(initOf(fetchImpl.mock.calls[0] as unknown[]).body))).toEqual({
      email: 'person@example.test',
      signupMarker: MARKER_VALUE,
    });
    expect(
      await client.confirmSignupCode({
        email: 'person@example.test',
        signupMarker: MARKER_VALUE,
        code: '123456',
      }),
    ).toEqual({ kind: 'error', reason: 'invalid_input' });
  });
});
