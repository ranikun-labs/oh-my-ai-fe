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
  type HandoffTransport,
} from '@/lib/beta-api/disconnect-handoff';
import type { Mock } from 'vitest';

// 테스트 전용 가짜 값이다. 실제 호스트·경로가 아니다. 운영 상수는 건드리지 않는다.
const BETA_ORIGIN = 'https://api.devai.ranikunlabs.com';
const HANDOFF_ORIGIN = 'https://handoff.example.test';
const HANDOFF_PATH = '/api/v1/auth/dev-ai/disconnect/handoff';
const READY: DisconnectConfig = {
  enabled: true,
  oauthHost: 'https://oauth.example.test',
  startPath: '/disconnect/start',
  consumePath: '/disconnect/consume',
  handoffOrigin: HANDOFF_ORIGIN,
};
const KEY = 'key-disconnect-1';
const BINDING = 'a'.repeat(64);
const BINDING_2 = 'b'.repeat(64);
const CLIENT = 'client-dev-ai';
const ACCESS = 'access-token-value';
const NOW = 1_800_000_000;

type HandoffInputNoToken = Omit<HandoffInput, 'accessToken'>;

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

// 전송기 목(origin 속성 포함). 실행 설정과 같은 승인 Origin을 가진다.
function handoffMock(
  impl: (req: HandoffInputNoToken) => Promise<HandoffResult>,
  origin: string | null = HANDOFF_ORIGIN,
): HandoffTransport {
  return Object.assign(vi.fn(impl), { origin }) as unknown as HandoffTransport;
}

function okDeps(overrides: Partial<DisconnectDeps> = {}): DisconnectDeps {
  let n = 0;
  return {
    start: vi.fn(async () => {
      n += 1;
      return { interactionUid: `uid-${n}`, bindingHash: BINDING };
    }),
    handoff: handoffMock(async (): Promise<HandoffResult> => ({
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
    handoff: handoffMock(async (): Promise<HandoffResult> => ({ kind: 'failed' })),
    consume: vi.fn(async () => ({ status: 'completed' })),
  };
}

function callCount(deps: DisconnectDeps): number {
  return [deps.start, deps.handoff, deps.consume].reduce(
    (sum, fn) => sum + (fn as unknown as Mock).mock.calls.length,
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

describe('execution gate: no step is called unless flag, values, and origin all match', () => {
  it('the shipped config is not ready, so nothing runs', async () => {
    expect(isDisconnectReady(DISCONNECT_CONFIG)).toBe(false);
    const deps = allDeps();
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT });
    expect(run.state.phase).toBe('incomplete');
    expect(run.state.reason).toBe('unavailable');
    expect(callCount(deps)).toBe(0);
  });

  it.each([
    ['flag OFF', { enabled: false }],
    ['oauthHost null', { oauthHost: null }],
    ['startPath null', { startPath: null }],
    ['consumePath null', { consumePath: null }],
    ['handoffOrigin null', { handoffOrigin: null }],
    ['oauthHost empty string', { oauthHost: '' }],
    ['startPath empty string', { startPath: '' }],
    ['consumePath empty string', { consumePath: '' }],
    ['handoffOrigin empty string', { handoffOrigin: '' }],
    ['handoffOrigin with :443', { handoffOrigin: `${HANDOFF_ORIGIN}:443` }],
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

  it('blocks when the execution config and the transport approve different origins, with zero calls', async () => {
    const deps = okDeps();
    const run = await runDisconnect(KEY, deps, {
      clientId: CLIENT,
      config: { ...READY, handoffOrigin: 'https://other.example.test' },
    });
    expect(run.state.reason).toBe('config_mismatch');
    expect(callCount(deps)).toBe(0);
  });

  it('blocks when the transport has no origin binding at all', async () => {
    const deps = okDeps({ handoff: handoffMock(async () => ({ kind: 'failed' }), null) });
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, config: READY });
    expect(run.state.phase).toBe('incomplete');
    expect(callCount(deps)).toBe(0);
  });

  it('with every value confirmed and matching, the flow runs and completes only on consume completed', async () => {
    const deps = okDeps();
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, config: READY });
    expect(run.state.phase).toBe('completed');
    expect(deps.consume).toHaveBeenCalledTimes(1);
  });
});

describe('② handoff origin: exact normalized origin only', () => {
  it('accepts the exact https origin string', () => {
    expect(parseHandoffOrigin(HANDOFF_ORIGIN)).toBe(HANDOFF_ORIGIN);
  });

  it.each([
    ['explicit default port :443 of a fresh origin', `${HANDOFF_ORIGIN}:443`],
    ['explicit default port :443 of the Beta origin', `${BETA_ORIGIN}:443`],
    ['uppercase host', 'https://HANDOFF.example.test'],
    ['trailing slash', `${HANDOFF_ORIGIN}/`],
    ['path', `${HANDOFF_ORIGIN}/path`],
    ['query', `${HANDOFF_ORIGIN}?x=1`],
    ['fragment', `${HANDOFF_ORIGIN}#f`],
    ['userinfo', 'https://user@handoff.example.test'],
    ['http scheme', 'http://handoff.example.test'],
    ['the Beta API origin itself', BETA_ORIGIN],
    ['the Beta API origin with trailing slash', `${BETA_ORIGIN}/`],
    ['empty string', ''],
    ['not a URL', 'not a url'],
    ['non-string', 42],
  ])('rejects %s', (_label, value) => {
    expect(parseHandoffOrigin(value)).toBeNull();
  });

  it('builds nothing when the approved origin is null or the Beta origin', () => {
    expect(buildHandoffRequest(input())).toBeNull();
    expect(buildHandoffRequest(input(), null)).toBeNull();
    expect(buildHandoffRequest(input(), BETA_ORIGIN)).toBeNull();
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

describe('② transport: builder and response check are wired to fetch', () => {
  const okResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it('sends exactly the expected request: URL, Bearer header, credentials omit, redirect error, JSON body', async () => {
    const fetch = vi.fn(async () => okResponse({ nonce: 'n-1', expiresAt: NOW + 30 }));
    const transport = createHandoffTransport({
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      nowSeconds: () => NOW,
    });
    await transport(input());
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${HANDOFF_ORIGIN}${HANDOFF_PATH}`);
    expect(init).toEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ACCESS}` },
      body: JSON.stringify({
        clientId: CLIENT,
        disconnectKey: KEY,
        bindingHash: BINDING,
        interactionUid: 'uid-1',
      }),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  });

  it.each([
    ['null origin', null],
    ['explicit :443 variant', `${HANDOFF_ORIGIN}:443`],
    ['uppercase host variant', 'https://HANDOFF.example.test'],
    ['trailing slash variant', `${HANDOFF_ORIGIN}/`],
    ['path variant', `${HANDOFF_ORIGIN}/x`],
    ['Beta API origin with :443', `${BETA_ORIGIN}:443`],
    ['Beta API origin', BETA_ORIGIN],
  ])('%s never calls fetch', async (_label, origin) => {
    const fetch = vi.fn(async () => okResponse({ nonce: 'n-1', expiresAt: NOW + 30 }));
    const transport = createHandoffTransport({
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: origin,
      nowSeconds: () => NOW,
    });
    expect(await transport(input())).toEqual({ kind: 'failed' });
    expect(fetch).not.toHaveBeenCalled();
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
    expect(await transport(input())).toEqual({ kind: 'failed' });
  });

  it('a synchronous throw from fetch is a failed result, not a throw', async () => {
    const transport = createHandoffTransport({
      fetch: (() => {
        throw new TypeError('sync down');
      }) as unknown as typeof fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      nowSeconds: () => NOW,
    });
    expect(await transport(input())).toEqual({ kind: 'failed' });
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

describe('session and key lifecycle (retry uses fresh values per attempt)', () => {
  it('a retry keeps the disconnectKey, passes clientId to ①, and uses only the current attempt values', async () => {
    const bindings = [BINDING, BINDING_2];
    let n = 0;
    const deps: DisconnectDeps = {
      start: vi.fn(async () => {
        const i = n;
        n += 1;
        return { interactionUid: `uid-${i + 1}`, bindingHash: bindings[i] };
      }),
      handoff: handoffMock(async (): Promise<HandoffResult> => ({
        kind: 'ok',
        nonce: `nonce-${n}`,
        expiresAt: NOW + 30,
      })),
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

    const startCalls = (deps.start as unknown as Mock).mock.calls;
    expect(startCalls).toEqual([
      [{ disconnectKey: KEY, clientId: CLIENT }],
      [{ disconnectKey: KEY, clientId: CLIENT }],
    ]);

    const handoffCalls = (deps.handoff as unknown as Mock).mock.calls;
    expect(handoffCalls[0][0]).toEqual({
      clientId: CLIENT,
      disconnectKey: KEY,
      bindingHash: BINDING,
      interactionUid: 'uid-1',
    });
    expect(handoffCalls[1][0]).toEqual({
      clientId: CLIENT,
      disconnectKey: KEY,
      bindingHash: BINDING_2,
      interactionUid: 'uid-2',
    });

    const consumeCalls = (deps.consume as unknown as Mock).mock.calls;
    expect(consumeCalls[0]).toEqual(['nonce-1', 'uid-1']);
    expect(consumeCalls[1]).toEqual(['nonce-2', 'uid-2']);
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
    expect((deps.handoff as unknown as Mock).mock.calls).toHaveLength(1);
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
      handoff: handoffMock(async (): Promise<HandoffResult> => ({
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
        handoff: handoffMock(async (): Promise<HandoffResult> => ({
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
