import {
  DISCONNECT_HANDOFF_ORIGIN,
  DISCONNECT_HANDOFF_PATH,
  DISCONNECT_SCREEN_COPY,
  INITIAL_DISCONNECT_STATE,
  buildHandoffRequest,
  classifyHandoffResponse,
  disconnectScreenOf,
  isValidBindingHash,
  isValidDisconnectValue,
  newDisconnectKey,
  nextDisconnectState,
  runDisconnect,
  type DisconnectDeps,
  type HandoffInput,
  type HandoffResult,
} from '@/lib/beta-api/disconnect-handoff';

const APPROVED = 'https://api.devai.ranikunlabs.com';
const KEY = 'key-disconnect-1';
const BINDING = 'a'.repeat(64);
const CLIENT = 'client-dev-ai';
const ACCESS = 'access-token-value';
const NOW = 1_800_000_000;

function input(overrides: Partial<HandoffInput> = {}): HandoffInput {
  return {
    origin: APPROVED,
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
      nonce: `nonce-${Math.random().toString(36).slice(2)}`,
      expiresAt: NOW + 30,
    })),
    consume: vi.fn(async () => ({ status: 'completed' })),
    ...overrides,
  };
}

describe('disconnectKey and format checks', () => {
  it('creates a 64-char printable key from 32 random bytes, once per call', () => {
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

describe('runDisconnect flow', () => {
  it('completes only when consume returns status completed', async () => {
    const deps = okDeps();
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, accessToken: ACCESS });
    expect(run.state.phase).toBe('completed');
    expect(deps.consume).toHaveBeenCalledTimes(1);
  });

  it('is incomplete when consume returns incomplete', async () => {
    const run = await runDisconnect(
      KEY,
      okDeps({ consume: vi.fn(async () => ({ status: 'incomplete' })) }),
      { clientId: CLIENT, accessToken: ACCESS },
    );
    expect(run.state.phase).toBe('incomplete');
  });

  it('is incomplete when consume gives no response', async () => {
    const run = await runDisconnect(KEY, okDeps({ consume: vi.fn(async () => null) }), {
      clientId: CLIENT,
      accessToken: ACCESS,
    });
    expect(run.state.phase).toBe('incomplete');
  });

  it('is incomplete when the handoff step fails, and consume is not called', async () => {
    const deps = okDeps({
      handoff: vi.fn(async () => ({ kind: 'error', code: 'forbidden' }) as const),
    });
    const run = await runDisconnect(KEY, deps, { clientId: CLIENT, accessToken: ACCESS });
    expect(run.state.phase).toBe('incomplete');
    expect(deps.consume).not.toHaveBeenCalled();
  });

  it('times out a hanging step and ends incomplete', async () => {
    const deps = okDeps({ start: vi.fn(() => new Promise<null>(() => {})) });
    const run = await runDisconnect(KEY, deps, {
      clientId: CLIENT,
      accessToken: ACCESS,
      timeoutMs: 10,
    });
    expect(run.state.phase).toBe('incomplete');
    expect(run.state.reason).toBe('start_failed');
  });

  it('calls no step when a step function is not provided (null)', async () => {
    const start = vi.fn(async () => ({ interactionUid: 'u', bindingHash: BINDING }));
    const run = await runDisconnect(
      KEY,
      { start, handoff: undefined, consume: undefined },
      {
        clientId: CLIENT,
        accessToken: ACCESS,
      },
    );
    expect(run.state.phase).toBe('incomplete');
    expect(start).not.toHaveBeenCalled();
  });

  it('retry keeps the same disconnectKey and always starts from step 1 with fresh values', async () => {
    const seenUids: string[] = [];
    const seenNonces: string[] = [];
    let n = 0;
    const deps: DisconnectDeps = {
      start: vi.fn(async (key) => {
        expect(key).toBe(KEY);
        n += 1;
        return { interactionUid: `uid-${n}`, bindingHash: BINDING };
      }),
      handoff: vi.fn(async (req): Promise<HandoffResult> => {
        seenUids.push(req.interactionUid);
        const nonce = `nonce-${n}`;
        seenNonces.push(nonce);
        return { kind: 'ok', nonce, expiresAt: NOW + 30 };
      }),
      consume: vi.fn(async () => ({ status: n === 1 ? 'incomplete' : 'completed' })),
    };
    const first = await runDisconnect(KEY, deps, { clientId: CLIENT, accessToken: ACCESS });
    const second = await runDisconnect(KEY, deps, { clientId: CLIENT, accessToken: ACCESS });
    expect(first.state.phase).toBe('incomplete');
    expect(second.state.phase).toBe('completed');
    expect(deps.start).toHaveBeenCalledTimes(2);
    expect(seenUids).toEqual(['uid-1', 'uid-2']);
    expect(seenNonces[0]).not.toBe(seenNonces[1]);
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
      { clientId: CLIENT, accessToken: ACCESS },
    );
    expect(JSON.stringify(run.state)).not.toContain('SECRET-NONCE-VALUE');
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});

describe('handoff request builder (step 2)', () => {
  it('builds a Bearer POST with the JSON body, no cookie, no redirect, token only in headers and body', () => {
    const req = buildHandoffRequest(input());
    expect(req).not.toBeNull();
    expect(req!.url).toBe(`${APPROVED}${DISCONNECT_HANDOFF_PATH}`);
    expect(req!.url).not.toContain(ACCESS);
    expect(req!.init.method).toBe('POST');
    expect(req!.init.credentials).toBe('omit');
    expect(req!.init.redirect).toBe('error');
    expect((req!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${ACCESS}`);
    expect(req!.init.body).toBe(
      JSON.stringify({
        clientId: CLIENT,
        disconnectKey: KEY,
        bindingHash: BINDING,
        interactionUid: 'uid-1',
      }),
    );
  });

  it('builds nothing when the origin is null (step 2 host not confirmed)', () => {
    expect(DISCONNECT_HANDOFF_ORIGIN).toBeNull();
    expect(buildHandoffRequest(input({ origin: null }))).toBeNull();
  });

  it('builds nothing for a non-approved origin', () => {
    expect(buildHandoffRequest(input({ origin: 'https://api.other.example' }))).toBeNull();
  });

  it.each([
    ['empty access token', { accessToken: '' }],
    ['space in disconnectKey', { disconnectKey: 'bad key' }],
    ['space in interactionUid', { interactionUid: 'bad uid' }],
    ['uppercase binding hash', { bindingHash: 'A'.repeat(64) }],
    ['short binding hash', { bindingHash: 'a'.repeat(10) }],
    ['too long key', { disconnectKey: 'x'.repeat(129) }],
  ] as Array<[string, Partial<HandoffInput>]>)('rejects %s', (_label, overrides) => {
    expect(buildHandoffRequest(input(overrides))).toBeNull();
  });
});

describe('handoff response classification (step 2)', () => {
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

  it('HTTP 200 from step 2 alone is not a completion', async () => {
    const run = await runDisconnect(KEY, okDeps({ consume: undefined }), {
      clientId: CLIENT,
      accessToken: ACCESS,
    });
    expect(run.state.phase).toBe('incomplete');
  });
});
