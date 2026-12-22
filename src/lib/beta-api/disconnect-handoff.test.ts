import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_LOGIN_PATH,
  DISCONNECT_SCREEN_COPY,
  DISCONNECT_SESSION_STORAGE_KEY,
  buildConsumeUrl,
  buildHandoffRequest,
  buildStartUrl,
  classifyHandoffResponse,
  createHandoffTransport,
  disconnectScreenOf,
  isDisconnectReady,
  isValidBindingHash,
  isValidDisconnectValue,
  newDisconnectKey,
  loginForDisconnect,
  parseHandoffOrigin,
  resumeDisconnect,
  confirmRetry,
  inspectRetry,
  startDisconnect,
  type DisconnectConfig,
  type HandoffInput,
  type HandoffTransport,
  type KeyValueStore,
  type ReturnLocation,
} from '@/lib/beta-api/disconnect-handoff';

// 테스트 전용 가짜 값이다. 실제 호스트·경로가 아니다. 운영 상수는 건드리지 않는다.
const BETA_ORIGIN = 'https://api.devai.ranikunlabs.com';
// 계약 f3e470c §10.2.b:1101: Core 호스트 = APPROVED_BETA_API_ORIGIN. 테스트도 이 값을 쓴다.
const HANDOFF_ORIGIN = BETA_ORIGIN;
const OAUTH = 'https://oauth.example.test';
const READY: DisconnectConfig = {
  enabled: true,
  clientId: 'client-dev-ai',
  oauthHost: OAUTH,
  startPath: '/disconnect/start',
  consumePath: '/disconnect/consume',
  handoffOrigin: HANDOFF_ORIGIN,
};
const KEY = 'key-disconnect-1';
const BINDING = 'a'.repeat(64);
const UID = 'uid-1';
const NONCE = 'NONCE-VALUE-0123456789';
const CLIENT = 'client-dev-ai';
const ACCESS = 'access-token-value';
const NOW = 1_800_000_000;
const RETURN_PATH = '/connect';
// 운영 상수가 켜진 뒤에도 OFF 설정으로 게이트 동작을 시험하려고 쓴다.
const OFF: DisconnectConfig = { ...DISCONNECT_CONFIG, enabled: false };
// 운영 값은 그대로 두고 스위치만 켠 설정.
const SHIPPED_ON: DisconnectConfig = { ...DISCONNECT_CONFIG, enabled: true };

function memStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function flowDeps(overrides: { now?: () => number; newKey?: () => string } = {}) {
  return {
    store: memStore(),
    assign: vi.fn<(url: string) => void>(),
    replaceUrl: vi.fn<(url: string) => void>(),
    now: () => NOW,
    newKey: () => KEY,
    ...overrides,
  };
}

function okFetch(nonce = NONCE) {
  return vi.fn(
    async () => new Response(JSON.stringify({ nonce, expiresAt: NOW + 30 }), { status: 200 }),
  );
}

function transportWith(
  fetch: ReturnType<typeof okFetch>,
  origin: string | null = HANDOFF_ORIGIN,
): HandoffTransport {
  return createHandoffTransport({
    fetch,
    accessToken: ACCESS,
    approvedHandoffOrigin: origin,
  });
}

function fragmentOf(uid = UID, hash = BINDING): ReturnLocation {
  return { pathname: RETURN_PATH, search: '', hash: `#interactionUid=${uid}&bindingHash=${hash}` };
}

describe('disconnectKey and format checks', () => {
  it('creates a 64-char printable key from 32 random bytes', () => {
    const key = newDisconnectKey((bytes) => {
      bytes.fill(0xab);
      return bytes;
    });
    expect(key).toBe('ab'.repeat(32));
    expect(isValidDisconnectValue(key)).toBe(true);
  });

  it.each(['', 'has space', 'tab\there', 'newline\n', '한글키', 'x'.repeat(129)])(
    'rejects an invalid value %j',
    (value) => {
      expect(isValidDisconnectValue(value)).toBe(false);
    },
  );

  it('requires a 64-character lowercase hex binding hash', () => {
    expect(isValidBindingHash(BINDING)).toBe(true);
    expect(isValidBindingHash('A'.repeat(64))).toBe(false);
    expect(isValidBindingHash('a'.repeat(63))).toBe(false);
  });
});

describe('execution gate: nothing moves unless flag and values are confirmed', () => {
  it('the shipped config is off, and turning only the flag on makes it ready with the approved destinations', () => {
    expect(DISCONNECT_CONFIG.enabled).toBe(false);
    expect(isDisconnectReady(DISCONNECT_CONFIG)).toBe(false);
    expect(buildStartUrl(DISCONNECT_CONFIG, 'devai-claude', KEY)).toBeNull();
    expect(DISCONNECT_CONFIG.clientId).toBe('devai-claude');
    expect(DISCONNECT_CONFIG.oauthHost).toBe('https://oauth.devai.ranikunlabs.com');
    expect(DISCONNECT_CONFIG.startPath).toBe('/disconnect/start');
    expect(DISCONNECT_CONFIG.consumePath).toBe('/disconnect/consume');
    expect(DISCONNECT_CONFIG.handoffOrigin).toBe(APPROVED_BETA_API_ORIGIN);
    expect(isDisconnectReady(SHIPPED_ON)).toBe(true);
  });

  it('with the shipped values turned on, ① and ④ go only to the OAuth host, and ② only to the approved origin', () => {
    const start = new URL(buildStartUrl(SHIPPED_ON, 'devai-claude', KEY) as string);
    expect(start.origin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(start.pathname).toBe('/disconnect/start');

    const consume = new URL(buildConsumeUrl(SHIPPED_ON, NONCE, UID) as string);
    expect(consume.origin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(consume.pathname).toBe('/disconnect/consume');
    expect(consume.search).toBe('');

    const built = buildHandoffRequest(
      {
        accessToken: ACCESS,
        clientId: 'devai-claude',
        disconnectKey: KEY,
        bindingHash: BINDING,
        interactionUid: UID,
      },
      SHIPPED_ON.handoffOrigin,
    );
    expect(built?.url).toBe(`${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/disconnect/handoff`);
  });

  it('with the shipped values turned on, starting the flow assigns only the OAuth start URL', () => {
    const deps = flowDeps();
    expect(startDisconnect(deps, SHIPPED_ON, 'devai-claude')).toEqual({
      kind: 'navigating',
    });
    expect(deps.assign).toHaveBeenCalledTimes(1);
    const target = new URL(deps.assign.mock.calls[0][0] as string);
    expect(target.origin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(target.pathname).toBe('/disconnect/start');
  });

  it('the login path is the Dev AI session login path, not the product login path', () => {
    expect(DISCONNECT_LOGIN_PATH).toBe('/api/v1/auth/dev-ai/session/login');
    expect(DISCONNECT_LOGIN_PATH).not.toBe('/api/v1/auth/login');
  });

  it('login posts loginId and password to the approved origin with credentials omitted', async () => {
    const fetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ accessToken: ACCESS, tokenType: 'Bearer' }), { status: 200 }),
    );
    const result = await loginForDisconnect({
      fetch,
      approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
      userId: 'dev-login',
      password: 'pw',
    });
    expect(result).toEqual({ kind: 'ok', accessToken: ACCESS });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${APPROVED_BETA_API_ORIGIN}/api/v1/auth/dev-ai/session/login`);
    expect(JSON.parse(String(init.body))).toEqual({ loginId: 'dev-login', password: 'pw' });
    expect(init.credentials).toBe('omit');
  });

  it.each([
    ['flag OFF', { enabled: false }],
    ['oauthHost null', { oauthHost: null }],
    ['startPath null', { startPath: null }],
    ['consumePath null', { consumePath: null }],
    ['handoffOrigin null', { handoffOrigin: null }],
    ['oauthHost empty', { oauthHost: '' }],
    ['startPath empty', { startPath: '' }],
    ['consumePath empty', { consumePath: '' }],
    ['handoffOrigin empty', { handoffOrigin: '' }],
    ['oauthHost with a path', { oauthHost: `${OAUTH}/x` }],
    ['handoffOrigin with :443', { handoffOrigin: `${HANDOFF_ORIGIN}:443` }],
    ['clientId null', { clientId: null }],
    ['clientId empty', { clientId: '' }],
  ] as Array<[string, Partial<DisconnectConfig>]>)(
    'with %s, ① does not navigate and writes nothing',
    (_label, override) => {
      const deps = flowDeps();
      expect(startDisconnect(deps, { ...READY, ...override }, CLIENT)).toEqual({
        kind: 'unavailable',
      });
      expect(deps.assign).not.toHaveBeenCalled();
      expect(deps.store.map.size).toBe(0);
    },
  );

  it('with a gated config, the return step does not call handoff or navigate', async () => {
    const fetch = okFetch();
    const deps = flowDeps();
    const result = await resumeDisconnect(
      deps,
      { ...READY, enabled: false },
      CLIENT,
      transportWith(fetch),
      fragmentOf(),
    );
    expect(result).toEqual({ kind: 'unavailable' });
    expect(fetch).not.toHaveBeenCalled();
    expect(deps.assign).not.toHaveBeenCalled();
  });
});

describe('① top-level start: GET query carries clientId and disconnectKey only', () => {
  it('navigates the top level to the start URL with exactly two query values, and stores only the key and time', () => {
    const deps = flowDeps();
    expect(startDisconnect(deps, READY, CLIENT)).toEqual({ kind: 'navigating' });
    expect(deps.assign).toHaveBeenCalledTimes(1);
    const url = new URL(deps.assign.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe(`${OAUTH}/disconnect/start`);
    expect(Array.from(url.searchParams.entries())).toEqual([
      ['clientId', CLIENT],
      ['disconnectKey', KEY],
    ]);
    expect(url.hash).toBe('');
    expect(JSON.parse(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)!)).toEqual({
      disconnectKey: KEY,
      startedAt: NOW,
    });
  });

  it('a new start always makes a new key and overwrites the stored one', () => {
    const deps = flowDeps({ newKey: () => 'fresh-key' });
    deps.store.setItem(
      DISCONNECT_SESSION_STORAGE_KEY,
      JSON.stringify({ disconnectKey: KEY, startedAt: NOW }),
    );
    startDisconnect(deps, READY, CLIENT);
    expect(new URL(deps.assign.mock.calls[0][0]).searchParams.get('disconnectKey')).toBe(
      'fresh-key',
    );
    expect(JSON.parse(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)!).disconnectKey).toBe(
      'fresh-key',
    );
  });

  it('#retry without a stored key: no navigation, no storage write, no new key', () => {
    const deps = flowDeps({ newKey: () => 'new-key' });
    expect(inspectRetry(deps, READY)).toEqual({ kind: 'no_session' });
    expect(confirmRetry(deps, READY, CLIENT)).toEqual({ kind: 'no_session' });
    expect(deps.assign).not.toHaveBeenCalled();
    expect(deps.store.map.size).toBe(0);
  });

  it('#retry with a stored key does not move by itself; the click restarts ① with the stored key', () => {
    const deps = flowDeps({ newKey: () => 'unused-key', now: () => NOW + 900 });
    deps.store.setItem(
      DISCONNECT_SESSION_STORAGE_KEY,
      JSON.stringify({ disconnectKey: KEY, startedAt: NOW }),
    );
    expect(inspectRetry(deps, READY)).toEqual({ kind: 'confirm' });
    expect(deps.assign).not.toHaveBeenCalled();
    expect(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)).toBe(
      JSON.stringify({ disconnectKey: KEY, startedAt: NOW }),
    );
    expect(confirmRetry(deps, READY, CLIENT)).toEqual({ kind: 'navigating' });
    expect(new URL(deps.assign.mock.calls[0][0]).searchParams.get('disconnectKey')).toBe(KEY);
    expect(JSON.parse(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)!)).toEqual({
      disconnectKey: KEY,
      startedAt: NOW + 900,
    });
  });

  it('#retry is blocked by the gate: unavailable, no navigation, no storage write', () => {
    const deps = flowDeps();
    deps.store.setItem(
      DISCONNECT_SESSION_STORAGE_KEY,
      JSON.stringify({ disconnectKey: KEY, startedAt: NOW }),
    );
    expect(inspectRetry(deps, OFF)).toEqual({ kind: 'unavailable' });
    expect(confirmRetry(deps, OFF, CLIENT)).toEqual({ kind: 'unavailable' });
    expect(deps.assign).not.toHaveBeenCalled();
  });

  it('buildStartUrl refuses an invalid key', () => {
    expect(buildStartUrl(READY, CLIENT, 'bad key')).toBeNull();
  });
});

describe('resume: fragment-only return, ② handoff, then ④ top-level navigation', () => {
  it('reads the fragment, clears it at once, posts ②, and navigates ④ with nonce only in the fragment', async () => {
    const fetch = okFetch();
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(fetch), fragmentOf());

    expect(result).toEqual({ kind: 'consume_navigating' });
    expect(deps.replaceUrl).toHaveBeenCalledWith(RETURN_PATH);

    // ② 요청: 승인 Origin, Bearer, credentials omit, 본문 전체 일치
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${HANDOFF_ORIGIN}/api/v1/auth/dev-ai/disconnect/handoff`);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${ACCESS}`);
    expect(init.credentials).toBe('omit');
    expect(JSON.parse(init.body as string)).toEqual({
      clientId: CLIENT,
      disconnectKey: KEY,
      bindingHash: BINDING,
      interactionUid: UID,
    });

    // ④ 이동: nonce와 interactionUid는 fragment에만, query는 비어 있다
    expect(deps.assign).toHaveBeenCalledTimes(2);
    const consume = new URL(deps.assign.mock.calls[1][0]);
    expect(consume.origin + consume.pathname).toBe(`${OAUTH}/disconnect/consume`);
    expect(consume.search).toBe('');
    expect(Array.from(new URLSearchParams(consume.hash.slice(1)).entries())).toEqual([
      ['nonce', NONCE],
      ['interactionUid', UID],
    ]);
  });

  it('the nonce never appears in the ④ query or path (MUST NOT)', async () => {
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    await resumeDisconnect(deps, READY, CLIENT, transportWith(okFetch()), fragmentOf());
    const consumeUrl = deps.assign.mock.calls[1][0];
    const [beforeHash] = consumeUrl.split('#');
    expect(beforeHash).not.toContain(NONCE);
    expect(new URL(consumeUrl).search).toBe('');
    expect(buildConsumeUrl(READY, NONCE, UID)).toBe(consumeUrl);
  });

  it('the nonce is not stored, logged, or kept in state (localStorage, sessionStorage, console)', async () => {
    const storageSet = vi.spyOn(Storage.prototype, 'setItem');
    const logs = [
      vi.spyOn(console, 'log'),
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'info'),
    ];
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    await resumeDisconnect(deps, READY, CLIENT, transportWith(okFetch()), fragmentOf());

    for (const call of storageSet.mock.calls) {
      expect(call.join(' ')).not.toContain(NONCE);
    }
    for (const value of deps.store.map.values()) {
      expect(value).not.toContain(NONCE);
    }
    for (const spy of logs) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(NONCE);
    }
    storageSet.mockRestore();
    logs.forEach((s) => s.mockRestore());
  });

  it('the FE never reports completed: the result is only in_progress after ④', async () => {
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const result = await resumeDisconnect(
      deps,
      READY,
      CLIENT,
      transportWith(okFetch()),
      fragmentOf(),
    );
    expect(disconnectScreenOf(result)).toBe('in_progress');
    for (const copy of Object.values(DISCONNECT_SCREEN_COPY)) {
      expect(copy).not.toContain('완료');
    }
  });

  it('a query value is ignored and rejected: restart, no handoff, no navigation', async () => {
    const fetch = okFetch();
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    for (const search of [`?interactionUid=${UID}`, `?bindingHash=${BINDING}`, `?nonce=${NONCE}`]) {
      const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(fetch), {
        ...fragmentOf(),
        search,
      });
      expect(result).toEqual({ kind: 'restart_required', reason: 'query_values' });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(deps.assign).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['no fragment', { hash: '' }],
    ['extra key', { hash: `#interactionUid=${UID}&bindingHash=${BINDING}&x=1` }],
    ['missing bindingHash', { hash: `#interactionUid=${UID}` }],
    ['malformed uid', { hash: `#interactionUid=bad%20uid&bindingHash=${BINDING}` }],
    ['malformed hash', { hash: `#interactionUid=${UID}&bindingHash=ABC` }],
  ])('%s restarts from ① without handoff', async (_label, override) => {
    const fetch = okFetch();
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(fetch), {
      ...fragmentOf(),
      ...override,
    });
    expect(result).toEqual({ kind: 'restart_required', reason: 'bad_fragment' });
    expect(fetch).not.toHaveBeenCalled();
    expect(deps.replaceUrl).toHaveBeenCalledWith(RETURN_PATH);
  });

  it('a return with no stored session restarts without handoff', async () => {
    const fetch = okFetch();
    const deps = flowDeps();
    const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(fetch), fragmentOf());
    expect(result).toEqual({ kind: 'restart_required', reason: 'no_session' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('the 600-second interaction limit: 600 proceeds, 601 restarts', async () => {
    const fetch = okFetch();
    const ok = flowDeps({ now: () => NOW });
    startDisconnect({ ...ok, now: () => NOW - 600 }, READY, CLIENT);
    expect(await resumeDisconnect(ok, READY, CLIENT, transportWith(fetch), fragmentOf())).toEqual({
      kind: 'consume_navigating',
    });

    const late = flowDeps({ now: () => NOW });
    startDisconnect({ ...late, now: () => NOW - 601 }, READY, CLIENT);
    const expired = await resumeDisconnect(late, READY, CLIENT, transportWith(fetch), fragmentOf());
    expect(expired).toEqual({ kind: 'restart_required', reason: 'expired' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a failed ② does not navigate ④', async () => {
    const fetch = vi.fn(async () => new Response('x', { status: 500 }));
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(fetch), fragmentOf());
    expect(result).toEqual({ kind: 'failed', reason: 'handoff_failed' });
    expect(deps.assign).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['{"error":"DEV_AI_NOT_GRANTED"}', 'invalid'],
    ['{"code":"DEV_AI_NOT_GRANTED"}', 'invalid'],
    ['{"error":"CSRF_INVALID"}', 'forbidden'],
    ['not json', 'forbidden'],
  ])('a 403 from the login with body %s is %s, not a retryable failure', async (body, kind) => {
    const fetch = vi.fn(async () => new Response(body, { status: 403 }));
    await expect(
      loginForDisconnect({
        fetch,
        approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
        userId: 'u',
        password: 'p',
      }),
    ).resolves.toEqual({ kind });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('a config origin other than the approved origin blocks the return flow', async () => {
    const fetch = okFetch();
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const result = await resumeDisconnect(
      deps,
      { ...READY, handoffOrigin: 'https://other.example.test' },
      CLIENT,
      transportWith(fetch),
      fragmentOf(),
    );
    // 승인 Origin이 아니면 설정이 준비되지 않은 것으로 본다(요청 0건).
    expect(result).toEqual({ kind: 'unavailable' });
    expect(fetch).not.toHaveBeenCalled();
    expect(deps.assign).toHaveBeenCalledTimes(1);
  });
});

describe('② Origin: only the approved Beta API origin string', () => {
  it('accepts the approved origin string (계약 f3e470c §10.2.b:1101)', () => {
    expect(parseHandoffOrigin(BETA_ORIGIN)).toBe(BETA_ORIGIN);
  });

  it.each([
    ['other host (handoff.example.test)', 'https://handoff.example.test'],
    ['other subdomain of the approved host', 'https://evil.api.devai.ranikunlabs.com'],
    ['suffix-extended host', 'https://api.devai.ranikunlabs.com.evil.test'],
    ['http scheme of the approved host', 'http://api.devai.ranikunlabs.com'],
    ['explicit :443 of the approved origin', `${BETA_ORIGIN}:443`],
    ['other port', 'https://api.devai.ranikunlabs.com:8443'],
    ['uppercase host', 'https://API.devai.ranikunlabs.com'],
    ['trailing slash', `${BETA_ORIGIN}/`],
    ['path that is a contract path', `${BETA_ORIGIN}/api/v1/auth/login`],
    ['path string', `${BETA_ORIGIN}/path`],
    ['query', `${BETA_ORIGIN}?x=1`],
    ['fragment', `${BETA_ORIGIN}#f`],
    ['userinfo', 'https://user@api.devai.ranikunlabs.com'],
    ['empty string', ''],
    ['not a URL', 'not a url'],
  ])('rejects %s', (_label, value) => {
    expect(parseHandoffOrigin(value)).toBeNull();
  });

  it('login with a null or rejected origin sends no request', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 200 }));
    await expect(
      loginForDisconnect({ fetch, approvedHandoffOrigin: null, userId: 'u', password: 'p' }),
    ).resolves.toEqual({ kind: 'failed' });
    await expect(
      loginForDisconnect({
        fetch,
        approvedHandoffOrigin: 'https://handoff.example.test',
        userId: 'u',
        password: 'p',
      }),
    ).resolves.toEqual({ kind: 'failed' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('changing the options after creation does not move the Bearer request to another origin', async () => {
    const fetch = okFetch();
    const opts = {
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN as string | null,
    };
    const transport = createHandoffTransport(opts);
    expect(transport.origin).toBe(HANDOFF_ORIGIN);
    opts.approvedHandoffOrigin = 'https://other.example.test';
    opts.accessToken = 'changed-token';
    await transport({
      clientId: CLIENT,
      disconnectKey: KEY,
      bindingHash: BINDING,
      interactionUid: UID,
    });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url.startsWith(HANDOFF_ORIGIN)).toBe(true);
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${ACCESS}`);
  });

  it('the transport never calls fetch for a rejected origin', async () => {
    for (const origin of [null, `${BETA_ORIGIN}:443`, 'https://handoff.example.test']) {
      const fetch = okFetch();
      const transport = transportWith(fetch, origin);
      expect(
        await transport({
          clientId: CLIENT,
          disconnectKey: KEY,
          bindingHash: BINDING,
          interactionUid: UID,
        }),
      ).toEqual({ kind: 'failed' });
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it.each([
    ['empty access token', { accessToken: '' }],
    ['space in disconnectKey', { disconnectKey: 'bad key' }],
    ['uppercase binding hash', { bindingHash: 'A'.repeat(64) }],
  ] as Array<[string, Partial<HandoffInput>]>)('builder rejects %s', (_label, overrides) => {
    const base: HandoffInput = {
      accessToken: ACCESS,
      clientId: CLIENT,
      disconnectKey: KEY,
      bindingHash: BINDING,
      interactionUid: UID,
    };
    expect(buildHandoffRequest({ ...base, ...overrides }, HANDOFF_ORIGIN)).toBeNull();
  });
});

describe('classifyHandoffResponse', () => {
  const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it('accepts 200 with a nonce that expires within 60 seconds', async () => {
    expect(await classifyHandoffResponse(ok({ nonce: 'n-1', expiresAt: NOW + 60 }))).toEqual({
      kind: 'ok',
      nonce: 'n-1',
      expiresAt: NOW + 60,
    });
  });

  it.each([
    ['bad nonce format', { nonce: 'has space', expiresAt: NOW + 30 }],
    ['non-number expiresAt', { nonce: 'n', expiresAt: 'soon' }],
    ['NaN expiresAt', { nonce: 'n', expiresAt: Number.NaN }],
  ])('treats %s as failed', async (_label, body) => {
    expect((await classifyHandoffResponse(ok(body))).kind).toBe('failed');
  });

  it('accepts a far-off or already-past expiresAt, because clock skew never fails the flow', async () => {
    expect((await classifyHandoffResponse(ok({ nonce: 'n', expiresAt: NOW - 3600 }))).kind).toBe(
      'ok',
    );
    expect((await classifyHandoffResponse(ok({ nonce: 'n', expiresAt: NOW + 3600 }))).kind).toBe(
      'ok',
    );
  });

  it('accepts a response without expiresAt (optional field)', async () => {
    expect(await classifyHandoffResponse(ok({ nonce: 'n-1' }))).toEqual({
      kind: 'ok',
      nonce: 'n-1',
      expiresAt: null,
    });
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
    const result = await classifyHandoffResponse(res);
    expect(result).toEqual({ kind: 'error', code });
    expect(JSON.stringify(result)).not.toContain('SECRET-ERROR-TEXT');
  });
});

describe('screens and URL builders', () => {
  it('screen copy has no completion wording', () => {
    expect(Object.values(DISCONNECT_SCREEN_COPY).join(' ')).not.toContain('완료');
  });

  it('the consume URL is null when the flow is not ready', () => {
    expect(buildConsumeUrl(OFF, NONCE, UID)).toBeNull();
    expect(buildStartUrl(OFF, CLIENT, KEY)).toBeNull();
  });
});

describe('② timeout (m2): a hanging handoff fails instead of completing', () => {
  const body = { clientId: CLIENT, disconnectKey: KEY, bindingHash: BINDING, interactionUid: UID };

  it('a fetch that never answers times out and fails', async () => {
    const transport = createHandoffTransport({
      fetch: vi.fn(() => new Promise<Response>(() => undefined)),
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      timeoutMs: 10,
    });
    expect(await transport(body)).toEqual({ kind: 'failed' });
  });

  it('a fetch that rejects on abort is a failed result, and the request carries an abort signal', async () => {
    const fetch = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const transport = createHandoffTransport({
      fetch,
      accessToken: ACCESS,
      approvedHandoffOrigin: HANDOFF_ORIGIN,
      timeoutMs: 10,
    });
    expect(await transport(body)).toEqual({ kind: 'failed' });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal?.aborted).toBe(true);
  });
});

describe('① and ④ URLs must stay on the operating host (m4)', () => {
  it.each([
    ['absolute other origin', 'https://evil.example.test/disconnect/start'],
    ['protocol-relative other host', '//evil.example.test/disconnect/start'],
  ])('①/④ refuse a path with %s', (_label, path) => {
    expect(buildStartUrl({ ...READY, startPath: path }, CLIENT, KEY)).toBeNull();
    expect(buildConsumeUrl({ ...READY, consumePath: path }, NONCE, UID)).toBeNull();
  });

  it('a same-origin path is built with the operating origin', () => {
    expect(new URL(buildStartUrl(READY, CLIENT, KEY)!).origin).toBe(OAUTH);
    expect(new URL(buildConsumeUrl(READY, NONCE, UID)!).origin).toBe(OAUTH);
  });
});

describe('stored key removal: only when the stored JSON is broken (NEW-MINOR-1)', () => {
  it('a malformed return fragment keeps the stored key', async () => {
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    const before = deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY);
    const result = await resumeDisconnect(deps, READY, CLIENT, transportWith(okFetch()), {
      ...fragmentOf(),
      hash: '#bad=1',
    });
    expect(result).toEqual({ kind: 'restart_required', reason: 'bad_fragment' });
    expect(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)).toBe(before);
  });

  it('a query value on the return keeps the stored key', async () => {
    const deps = flowDeps();
    startDisconnect(deps, READY, CLIENT);
    await resumeDisconnect(deps, READY, CLIENT, transportWith(okFetch()), {
      ...fragmentOf(),
      search: `?nonce=${NONCE}`,
    });
    expect(deps.store.map.has(DISCONNECT_SESSION_STORAGE_KEY)).toBe(true);
  });

  it('a broken stored JSON is removed and the flow restarts', async () => {
    const deps = flowDeps();
    deps.store.setItem(DISCONNECT_SESSION_STORAGE_KEY, '{not json');
    const result = await resumeDisconnect(
      deps,
      READY,
      CLIENT,
      transportWith(okFetch()),
      fragmentOf(),
    );
    expect(result).toEqual({ kind: 'restart_required', reason: 'no_session' });
    expect(deps.store.map.has(DISCONNECT_SESSION_STORAGE_KEY)).toBe(false);
  });

  it('an expired interaction keeps the stored key', async () => {
    const deps = flowDeps();
    startDisconnect({ ...deps, now: () => NOW - 601 }, READY, CLIENT);
    const result = await resumeDisconnect(
      deps,
      READY,
      CLIENT,
      transportWith(okFetch()),
      fragmentOf(),
    );
    expect(result).toEqual({ kind: 'restart_required', reason: 'expired' });
    expect(deps.store.map.has(DISCONNECT_SESSION_STORAGE_KEY)).toBe(true);
  });
});
