import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// refresh 경쟁 시나리오. 모든 값은 합성 데이터다.
const ORIGIN = APPROVED_BETA_API_ORIGIN;
const pathOf = (url: unknown) => String(url).replace(ORIGIN, '');

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function make(fetchImpl: typeof fetch) {
  return createDevAiAuthClient({
    origin: ORIGIN,
    enabled: true,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl,
  });
}

describe('refresh 결과가 늦게 도착해도 이후 상태를 덮어쓰지 않는다 (m1)', () => {
  it('로그아웃 중에 refresh가 성공해도 로그아웃 상태를 유지한다', async () => {
    const gate = deferred();
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.refresh) {
        await gate.promise;
        return json(200, { accessToken: 'tok-late' });
      }
      if (path === DEVAI_AUTH_PATHS.logout) return json(200);
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() =>
      expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh)).toBe(
        true,
      ),
    );
    // logout은 진행 중인 refresh가 끝난 뒤 나가므로, refresh를 풀어 준 뒤에 기다린다.
    const out = client.logout();
    gate.resolve();
    await out;
    expect(await pending).toBeNull();
    expect(client.getStatus()).toBe('signed_out');
    expect(client.getAccessToken()).toBeNull();
  });

  it('refresh가 실패하는 동안 새 로그인이 성공하면 새 로그인 상태를 유지한다', async () => {
    const gate = deferred();
    let loginCount = 0;
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) {
        loginCount += 1;
        return json(200, { accessToken: loginCount === 1 ? 'tok-a' : 'tok-new' });
      }
      if (path === DEVAI_AUTH_PATHS.refresh) {
        await gate.promise;
        return json(400, { error: 'invalid_grant' });
      }
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() =>
      expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh)).toBe(
        true,
      ),
    );
    await client.login({ loginId: 'a', password: 'p' });
    gate.resolve();
    await pending;
    expect(client.getStatus()).toBe('signed_in');
    expect(client.getAccessToken()).toBe('tok-new');
  });
});

describe('로그아웃은 진행 중인 refresh가 끝난 뒤에 보낸다', () => {
  it('refresh 응답 전에는 logout 요청이 나가지 않고, 끝난 뒤 나간다', async () => {
    const gate = deferred();
    const order: string[] = [];
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      order.push(path);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.refresh) {
        await gate.promise;
        return json(200, { accessToken: 'tok-b' });
      }
      if (path === DEVAI_AUTH_PATHS.logout) return json(200);
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() => expect(order).toContain(DEVAI_AUTH_PATHS.refresh));
    const out = client.logout();
    await new Promise((r) => setTimeout(r, 20));
    expect(order).not.toContain(DEVAI_AUTH_PATHS.logout);
    gate.resolve();
    expect(await out).toEqual({ kind: 'ok' });
    await pending;
    expect(order.indexOf(DEVAI_AUTH_PATHS.logout)).toBeGreaterThan(
      order.indexOf(DEVAI_AUTH_PATHS.refresh),
    );
    expect(client.getStatus()).toBe('signed_out');
  });
});

describe('로그아웃 직후 상태와 대기 상한 (D1)', () => {
  it('logout 호출 직후(await 전) 이미 signed_out이고 Bearer가 null이다', async () => {
    const gate = deferred();
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.refresh) {
        await gate.promise;
        return json(200, { accessToken: 'tok-b' });
      }
      if (path === DEVAI_AUTH_PATHS.logout) return json(200);
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() =>
      expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh)).toBe(
        true,
      ),
    );
    const out = client.logout();
    expect(client.getStatus()).toBe('signed_out');
    expect(client.getAccessToken()).toBeNull();
    const before = fetchImpl.mock.calls.length;
    expect(await client.authorizedPost('/api/v1/dev-ai/y')).toBeNull();
    expect(fetchImpl.mock.calls.length).toBe(before);
    gate.resolve();
    await out;
    await pending;
  });

  it('refresh가 끝나지 않아도 logout은 대기 상한 안에 끝나고 서버 logout을 보낸다', async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.refresh) return new Promise<Response>(() => {});
      if (path === DEVAI_AUTH_PATHS.logout) return json(200);
      return json(401);
    });
    const client = createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      logoutRefreshWaitMs: 50,
    });
    await client.login({ loginId: 'a', password: 'p' });
    void client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() =>
      expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh)).toBe(
        true,
      ),
    );
    expect(await client.logout()).toEqual({ kind: 'ok' });
    expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.logout)).toBe(true);
    expect(client.getStatus()).toBe('signed_out');
  });

  it('모든 요청에 시간 상한 signal이 붙는다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { accessToken: 'tok-a' }));
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const init = fetchImpl.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('로그아웃 뒤 늦게 도착한 401은 refresh를 시작하지 않는다 (R-1)', () => {
  it('보호 요청 진행 중 logout한 뒤 401이 오면 refresh 0회, null, signed_out이다', async () => {
    const gate = deferred();
    const fetchImpl = vi.fn().mockImplementation(async (url: string) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.logout) return json(200);
      if (path === DEVAI_AUTH_PATHS.refresh) return json(200, { accessToken: 'tok-revived' });
      await gate.promise;
      return json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await vi.waitFor(() =>
      expect(fetchImpl.mock.calls.some((c) => pathOf(c[0]) === '/api/v1/dev-ai/x')).toBe(true),
    );
    await client.logout();
    gate.resolve();
    expect(await pending).toBeNull();
    expect(
      fetchImpl.mock.calls.filter((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh),
    ).toHaveLength(0);
    expect(client.getStatus()).toBe('signed_out');
  });

  it('로그아웃 상태의 refreshSession은 refresh 요청을 보내지 않는다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { accessToken: 'tok-revived' }));
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.refreshSession()).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(client.getStatus()).toBe('signed_out');
  });
});

describe('같은 탭에서 토큰이 이미 바뀌었으면 refresh하지 않는다 (m2)', () => {
  it('요청에 쓴 토큰과 현재 토큰이 다르면 새 토큰으로 1회만 재시도한다', async () => {
    const gate = deferred();
    let loginCount = 0;
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) {
        loginCount += 1;
        return json(200, { accessToken: loginCount === 1 ? 'tok-old' : 'tok-new' });
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      if (auth === 'Bearer tok-old') {
        await gate.promise;
        return json(401);
      }
      return json(200);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    const pending = client.authorizedPost('/api/v1/dev-ai/x');
    await client.login({ loginId: 'a', password: 'p' });
    gate.resolve();
    const res = await pending;
    expect(res?.status).toBe(200);
    expect(
      fetchImpl.mock.calls.filter((c) => pathOf(c[0]) === DEVAI_AUTH_PATHS.refresh),
    ).toHaveLength(0);
  });
});

describe('여러 탭 직렬화 (m2)', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'locks');
  });

  it('navigator.locks가 있으면 refresh를 같은 이름의 락 안에서 보낸다', async () => {
    const request = vi.fn(async (_name: string, cb: () => Promise<Response | null>) => cb());
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true });
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const path = pathOf(url);
      if (path === DEVAI_AUTH_PATHS.login) return json(200, { accessToken: 'tok-a' });
      if (path === DEVAI_AUTH_PATHS.refresh) return json(200, { accessToken: 'tok-b' });
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer tok-b' ? json(200) : json(401);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.login({ loginId: 'a', password: 'p' });
    expect((await client.authorizedPost('/api/v1/dev-ai/x'))?.status).toBe(200);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('devai-auth-refresh');
  });
});
