import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  INITIAL_DISCONNECT_STATE,
  buildHandoffRequest,
  classifyHandoffResponse,
  createDisconnectSession,
  createHandoffTransport,
  disconnectScreenOf,
  isDisconnectReady,
  isValidBindingHash,
  isValidDisconnectValue,
  newDisconnectKey,
  nextDisconnectState,
  parseHandoffOrigin,
  runDisconnect,
  type DisconnectConfig,
  type DisconnectDeps,
  type HandoffInput,
  type HandoffResult,
} from '@/lib/beta-api/disconnect-handoff';

// 테스트 전용 가짜 값이다. 실제 호스트·경로가 아니다.
const BETA_ORIGIN = 'https://api.devai.ranikunlabs.com';
const HANDOFF_ORIGIN = 'https://handoff.example.test';
const READY: DisconnectConfig = {
  enabled: true,
  oauthHost: 'https://oauth.example.test',
  startPath: '/disconnect/start',
  consumePath: '/disconnect/consume',
  handoffOrigin: HANDOFF_ORIGIN,
};
const KEY = 'key-disconnect-1';
const BINDING = 'a'.repeat(64);
const CLIENT = 'client-dev-ai';
const ACCESS = 'access-token-value';
const NOW = 1_800_000_000;

function input(overrides: Partial<HandoffInput> = {}): HandoffInput {
  return {
    accessToken: ACCESS,
    clientId: CLIENT,
    disconnectKey: KEY,
    bindingHash: BINDING,
    interactionUid: 'uid-1',
    ...overrides,
  };
}

function okDeps(overrides: Partial<DisconnectDeps> = {}): DisconnectDeps {
  let n = 0;
  return {
    start: vi.fn(async () => {
      n += 1;
      return { interactionUid: `uid-${n}`, bindingHash: BINDING };
    }),
    handoff: vi.fn(async (): Promise<HandoffResult> => ({
      kind: 'ok',
      nonce: `nonce-${n}`,
      expiresAt: NOW + 30,
    })),
    consume: vi.fn(async () => ({ status: 'completed' })),
    ...overrides,
  };
}

function allDeps(): DisconnectDeps {
  return {
    start: vi.fn(async () => ({ interactionUid: 'u', bindingHash: BINDING })),
    handoff: vi.fn(async (): Promise<HandoffResult> => ({ kind: 'failed' })),
    consume: vi.fn(async () => ({ status: 'completed' })),
  };
}

function callCount(deps: DisconnectDeps): number {
  return [deps.start, deps.handoff, deps.consume].reduce(
    (sum, fn) => sum + (fn as unknown as { mock: { calls: unknown[] } }).mock.calls.length,
    0,
  );
}

describe('disconnectKey and format checks', () => {
  it('creates a 64-char printable key from 32 random bytes', () => {
    const key = newDisconnectKey((bytes) => {
      bytes.fill(0xab);
      return bytes;
    });
    expect(key).toBe('ab'.repeat(32));
    expect(isValidDisconnectValue(key)).toBe(true);
    expect(newDisconnectKey()).not.toBe(newDisconnectKey());
  });

  it.each(['', 'has space', 'tab\there', 'newline\n', '한글키', 'x'.repeat(129)])(
    'rejects an invalid value %j',
    (value) => {
      expect(isValidDisconnectValue(value)).toBe(false);
    },
  );

  it('accepts exactly 128 printable ASCII characters', () => {
    expect(isValidDisconnectValue('x'.repeat(128))).toBe(true);
  });

  it('requires a 64-character lowercase hex binding hash', () => {
    expect(isValidBindingHash(BINDING)).toBe(true);
    expect(isValidBindingHash('A'.repeat(64))).toBe(false);
    expect(isValidBindingHash('a'.repeat(63))).toBe(false);
  });
});

describe('state machine: completion only from consume status completed', () => {
  it('reaches completed only from consuming on CONSUME_COMPLETED', () => {
    let s = INITIAL_DISCONNECT_STATE;
    s = nextDisconnectState(s, { type: 'START' });
    s = nextDisconnectState(s, { type: 'START_OK' });
    s = nextDisconnectState(s, { type: 'HANDOFF_OK' });
    expect(s.phase).toBe('consuming');
    expect(nextDisconnectState(s, { type: 'CONSUME_COMPLETED' }).phase).toBe('completed');
  });

  it('a handoff success alone (HTTP 200) never completes', () => {
    let s = nextDisconnectState(INITIAL_DISCONNECT_STATE, { type: 'START' });
    s = nextDisconnectState(s, { type: 'START_OK' });
    s = nextDisconnectState(s, { type: 'HANDOFF_OK' });
    expect(s.phase).not.toBe('completed');
  });

  it.each([
    ['incomplete status', { type: 'CONSUME_OTHER' } as const],
    ['timeout', { type: 'TIMEOUT' } as const],
    ['failure', { type: 'FAILED', reason: 'x' } as const],
  ])('%s is incomplete and terminal', (_label, event) => {
    let s = nextDisconnectState(INITIAL_DISCONNECT_STATE, { type: 'START' });
    s = nextDisconnectState(s, { type: 'START_OK' });
    s = nextDisconnectState(s, { type: 'HANDOFF_OK' });
    const done = nextDisconnectState(s, event);
    expect(done.phase).toBe('incomplete');
    expect(nextDisconnectState(done, { type: 'CONSUME_COMPLETED' }).phase).toBe('incomplete');
  });

  it('maps only three screens, and idle has no screen', () => {
    expect(disconnectScreenOf(INITIAL_DISCONNECT_STATE)).toBeNull();
    expect(disconnectScreenOf({ phase: 'starting', reason: null })).toBe('in_progress');
    expect(disconnectScreenOf({ phase: 'handing_off', reason: null })).toBe('in_progress');
    expect(disconnectScreenOf({ phase: 'consuming', reason: null })).toBe('in_progress');
    expect(disconnectScreenOf({ phase: 'completed', reason: null })).toBe('completed');
    expect(disconnectScreenOf({ phase: 'incomplete', reason: 'timeout' })).toBe('incomplete');
    expect(DISCONNECT_SCREEN_COPY.completed).toBe('연결 해제가 완료됐어요.');
  });
});

describe('execution gate (A-M01): no step is called unless flag and all values are confirmed', () => {
  it('the shipped config is not ready, so nothing runs', () => {
    expect(isDisconnectReady(DISCONNECT_CONFIG)).toBe(false);
    const deps = allDeps();
    return runDisconnect(KEY, deps, { clientId: CLIENT }).then((run) => {
      expect(run.state.phase).toBe('incomplete');
      expect(run.state.reason).toBe('unavailable');
      expect(callCount(deps)).toBe(0);
    });
  });

  it.each([
    ['flag OFF', { enabled: false }],
    ['oauthHost null', { oauthHost: null }],
    ['startPath null', { startPath: null }],
    ['consumePath null', { consumePath: null }],
    ['handoffOrigin null', { handoffOrigin: null }],
  ] as Array<[string, Partial<DisconnectConfig>]>)(
    'with %s, zero calls and never completed even with all deps injected',
    async (_label, override) => {
      const deps = okDeps();
      const run = await runDisconnect(KEY, deps, {
        clientId: CLIENT,
        config: { ...READY, ...override },
      });
      expect(callCount(deps)).toBe(0);
      expect(run.state.phase).toBe('incomplete');
      expect(run.state.phase).not.toBe('completed');
    },
  );

  it('with every value confirmed, the flow runs and completes only on consume completed', async () => {
    const deps = okDeps();
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, config: READY });
    expect(run.state.phase).toBe('completed');
    expect(deps.consume).toHaveBeenCalledTimes(1);
  });
});

describe('② handoff origin (A-M01): only the Handoff-approved origin, never the Beta API origin', () => {
  it('builds a Bearer POST to the approved handoff origin, no cookie, no redirect', () => {
    const req = buildHandoffRequest(input(), HANDOFF_ORIGIN);
    expect(req).not.toBeNull();
    expect(req!.url).toBe(`${HANDOFF_ORIGIN}/api/v1/auth/dev-ai/disconnect/handoff`);
    expect(req!.url).not.toContain(ACCESS);
    expect(req!.init.method).toBe('POST');
    expect(req!.init.credentials).toBe('omit');
    expect(req!.init.redirect).toBe('error');
    expect((req!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${ACCESS}`);
  });

  it('refuses to build when the handoff origin is null (shipped default)', () => {
    expect(buildHandoffRequest(input())).toBeNull();
    expect(buildHandoffRequest(input(), null)).toBeNull();
  });

  it('refuses the Beta API origin, so a Bearer request can never go there', () => {
    expect(parseHandoffOrigin(BETA_ORIGIN)).toBeNull();
    expect(buildHandoffRequest(input(), BETA_ORIGIN)).toBeNull();
  });

  it('refuses non-https and path-carrying origins', () => {
    expect(parseHandoffOrigin('http://handoff.example.test')).toBeNull();
    expect(parseHandoffOrigin('https://handoff.example.test/path')).toBeNull();
  });

  it.each([
    ['empty access token', { accessToken: '' }],
    ['space in disconnectKey', { disconnectKey: 'bad key' }],
    ['space in interactionUid', { interactionUid: 'bad uid' }],
    ['uppercase binding hash', { bindingHash: 'A'.repeat(64) }],
    ['too long key', { disconnectKey: 'x'.repeat(129) }],
  ] as Array<[string, Partial<HandoffInput>]>)('rejects %s', (_label, overrides) => {
    expect(buildHandoffRequest(input(overrides), HANDOFF_ORIGIN)).toBeNull();
  });
});

describe('② transport (A-m03): builder and response check are wired to fetch', () => {
  const okResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it('a null handoff origin never calls fetch', async () => {
    const fetch = vi.fn(async () => okResponse({ nonce: 'n-1', expiresAt: NOW + 30 }));
    const transport = createHandoffTransport({
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: null,
      nowSeconds: () => NOW,
    });
    expect(await transport({ ...input() })).toEqual({ kind: 'failed' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends to the handoff origin only and returns the nonce for a valid 200', async () => {
    const fetch = vi.fn(async () => okResponse({ nonce: 'n-1', expiresAt: NOW + 30 }));
    const transport = createHandoffTransport({
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      nowSeconds: () => NOW,
    });
    const result = await transport({ ...input() });
    expect(result).toEqual({ kind: 'ok', nonce: 'n-1', expiresAt: NOW + 30 });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith(HANDOFF_ORIGIN)).toBe(true);
    expect(url.startsWith(BETA_ORIGIN)).toBe(false);
    expect(init.redirect).toBe('error');
  });

  it('a network failure is a failed result, not a throw', async () => {
    const transport = createHandoffTransport({
      fetch: vi.fn(async () => {
        throw new TypeError('network down');
      }),
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      nowSeconds: () => NOW,
    });
    expect(await transport({ ...input() })).toEqual({ kind: 'failed' });
  });

  it('② 200 alone is not a completion: with the real transport, consume incomplete stays incomplete', async () => {
    const consume = vi.fn(async () => ({ status: 'incomplete' }));
    const transport = createHandoffTransport({
      fetch: vi.fn(
        async () =>
          new Response(JSON.stringify({ nonce: 'n-1', expiresAt: NOW + 30 }), { status: 200 }),
      ),
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      nowSeconds: () => NOW,
    });
    const deps: DisconnectDeps = { start: okDeps().start, handoff: transport, consume };
    const run = await runDisconnect(KEY, deps, {
      clientId: CLIENT,
      config: READY,
      nowSeconds: () => NOW,
    });
    expect(consume).toHaveBeenCalledTimes(1);
    expect(run.state.phase).toBe('incomplete');
  });
});

describe('classifyHandoffResponse', () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('accepts 200 with a nonce that expires within 60 seconds', async () => {
    const result = await classifyHandoffResponse(ok({ nonce: 'n-1', expiresAt: NOW + 60 }), NOW);
    expect(result).toEqual({ kind: 'ok', nonce: 'n-1', expiresAt: NOW + 60 });
  });

  it.each([
    ['lifetime over 60s', { nonce: 'n', expiresAt: NOW + 61 }],
    ['already expired', { nonce: 'n', expiresAt: NOW }],
    ['bad nonce format', { nonce: 'has space', expiresAt: NOW + 30 }],
    ['missing expiresAt', { nonce: 'n' }],
  ])('treats %s as failed', async (_label, body) => {
    expect((await classifyHandoffResponse(ok(body), NOW)).kind).toBe('failed');
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [400, 'invalid_request'],
    [404, 'not_found'],
    [503, 'unavailable'],
    [500, 'unknown'],
  ] as const)('maps status %i to %s without reading the body text', async (status, code) => {
    const res = new Response(JSON.stringify({ error: 'SECRET-ERROR-TEXT' }), { status });
    const result = await classifyHandoffResponse(res, NOW);
    expect(result).toEqual({ kind: 'error', code });
    expect(JSON.stringify(result)).not.toContain('SECRET-ERROR-TEXT');
  });

  it('treats no response and an invalid JSON 200 as failed', async () => {
    expect(await classifyHandoffResponse(null, NOW)).toEqual({ kind: 'failed' });
    expect(await classifyHandoffResponse(new Response('<html>', { status: 200 }), NOW)).toEqual({
      kind: 'failed',
    });
  });
});

describe('session and key lifecycle (A-m01, A-m02)', () => {
  it('a retry in the same session keeps the disconnectKey and gets fresh uid and nonce', async () => {
    const seenUids: string[] = [];
    const seenNonces: string[] = [];
    let n = 0;
    const deps: DisconnectDeps = {
      start: vi.fn(async () => {
        n += 1;
        return { interactionUid: `uid-${n}`, bindingHash: BINDING };
      }),
      handoff: vi.fn(async (req): Promise<HandoffResult> => {
        seenUids.push(req.interactionUid);
        seenNonces.push(`nonce-${n}`);
        return { kind: 'ok', nonce: `nonce-${n}`, expiresAt: NOW + 30 };
      }),
      consume: vi.fn(async () => ({ status: n === 1 ? 'incomplete' : 'completed' })),
    };
    const session = createDisconnectSession(deps, {
      clientId: CLIENT,
      config: READY,
      nowSeconds: () => NOW,
      disconnectKey: KEY,
    });
    const first = await session.run();
    const second = await session.run();
    expect(session.key).toBe(KEY);
    expect(first.state.phase).toBe('incomplete');
    expect(second.state.phase).toBe('completed');
    expect(seenUids).toEqual(['uid-1', 'uid-2']);
    expect(seenNonces[0]).not.toBe(seenNonces[1]);
  });

  it('a reused interactionUid within the session fails the attempt before handoff', async () => {
    const deps = okDeps({
      start: vi.fn(async () => ({ interactionUid: 'same-uid', bindingHash: BINDING })),
    });
    const session = createDisconnectSession(deps, {
      clientId: CLIENT,
      config: READY,
      nowSeconds: () => NOW,
      disconnectKey: KEY,
    });
    await session.run();
    const second = await session.run();
    expect(second.state.phase).toBe('incomplete');
    expect(deps.handoff).toHaveBeenCalledTimes(1);
  });

  it('an invalid key ends incomplete (not idle) and calls no step', async () => {
    const deps = allDeps();
    const run = await runDisconnect('bad key', deps, { clientId: CLIENT, config: READY });
    expect(run.state.phase).toBe('incomplete');
    expect(run.state.reason).toBe('invalid_key');
    expect(callCount(deps)).toBe(0);
  });

  it('a synchronous throw from a step ends incomplete and does not reject', async () => {
    const deps = okDeps({
      start: vi.fn(() => {
        throw new Error('boom');
      }),
    });
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, config: READY });
    expect(run.state.phase).toBe('incomplete');
    expect(run.state.reason).toBe('start_failed');
  });

  it('times out a hanging step and ends incomplete', async () => {
    const deps = okDeps({ start: vi.fn(() => new Promise<null>(() => {})) });
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, config: READY, timeoutMs: 10 });
    expect(run.state.phase).toBe('incomplete');
    expect(run.state.reason).toBe('start_failed');
  });

  it('refuses to consume an nonce that expired by the time ③ is sent', async () => {
    const deps = okDeps({
      handoff: vi.fn(async (): Promise<HandoffResult> => ({
        kind: 'ok',
        nonce: 'n-1',
        expiresAt: NOW + 5,
      })),
    });
    const run = await runDisconnect(KEY, deps, {
      clientId: CLIENT,
      config: READY,
      nowSeconds: () => NOW + 5,
    });
    expect(run.state.reason).toBe('nonce_expired');
    expect(deps.consume).not.toHaveBeenCalled();
  });

  it('never stores the nonce or puts it in the state', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const run = await runDisconnect(
      KEY,
      okDeps({
        handoff: vi.fn(async (): Promise<HandoffResult> => ({
          kind: 'ok',
          nonce: 'SECRET-NONCE-VALUE',
          expiresAt: NOW + 30,
        })),
      }),
      { clientId: CLIENT, config: READY, nowSeconds: () => NOW },
    );
    expect(JSON.stringify(run.state)).not.toContain('SECRET-NONCE-VALUE');
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
