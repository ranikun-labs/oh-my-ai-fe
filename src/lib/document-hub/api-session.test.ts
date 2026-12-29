import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

import { createDocumentHubSession, type HubAuth } from './api-session';
import type { DocumentHubErrorCode } from './types';

// 모든 값은 합성 데이터다. 실제 네트워크 요청은 나가지 않는다. 인증은 실제 클라이언트를 가짜 fetch에 이어 쓴다.
const HUB = `${APPROVED_BETA_API_ORIGIN}/api/v1/document-hub`;
const ID = '0b7c1f52-6a51-4c39-9d0e-1f2a3b4c5d6e';
const CATEGORY = '7a1d3c2b-1111-4222-8333-944455556666';
const tokenOf = (sub: string, n = 1) => `h.${btoa(JSON.stringify({ sub, n }))}.s`;
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const failure = (status: number, error: string) => json(status, { error });
const summary = (over: object = {}) => ({
  id: ID,
  title: '제목',
  categoryId: CATEGORY,
  sizeBytes: 3,
  version: 1,
  source: 'web',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});
const draft = { title: '제목', categoryId: CATEGORY, content: '글' };

type Reply = () => Response | Promise<Response>;

interface Setup {
  // 문서 허브 요청에 차례로 줄 답
  hub: Reply[];
  // 갱신 요청에 줄 답
  refresh?: Reply;
  timeoutMs?: number;
}

async function start({
  hub,
  refresh = () => json(200, { accessToken: tokenOf('a', 2) }),
  timeoutMs,
}: Setup) {
  const calls: { url: string; init: RequestInit }[] = [];
  let account = 'a';
  let refreshes = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (url.endsWith(DEVAI_AUTH_PATHS.login)) return json(200, { accessToken: tokenOf(account) });
    if (url.endsWith(DEVAI_AUTH_PATHS.refresh)) {
      refreshes += 1;
      return refresh();
    }
    if (!url.startsWith(HUB)) return json(204);
    calls.push({ url: url.slice(HUB.length), init });
    const reply = hub[calls.length - 1];
    if (!reply) throw new Error('unexpected request');
    return reply();
  }) as typeof fetch;
  const auth = createDevAiAuthClient({
    origin: APPROVED_BETA_API_ORIGIN,
    enabled: true,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl,
  });
  const login = async (as: string) => {
    account = as;
    await auth.login({ loginId: 'synthetic', password: 'synthetic' });
  };
  await login('a');
  const session = createDocumentHubSession({
    origin: APPROVED_BETA_API_ORIGIN,
    auth,
    fetchImpl,
    timeoutMs,
  });
  const onEnded = vi.fn();
  session.watch(onEnded);
  const headersOf = (index: number) => new Headers(calls[index].init.headers);
  return { ...session, auth, login, calls, headersOf, onEnded, refreshes: () => refreshes };
}

const never: Reply = () => new Promise<Response>(() => {});
const lost: Reply = () => Promise.reject(new TypeError('connection lost'));
const no: Reply = () => failure(401, 'UNAUTHENTICATED');

// 시험이 원하는 때에 답을 놓아준다.
function held() {
  let give: (response: Response) => void = () => {};
  const reply: Reply = () => new Promise((resolve) => (give = resolve));
  return { reply, give: (response: Response) => give(response) };
}

describe('document hub api: 요청 모양', () => {
  it('찾기 말과 이어 읽을 자리를 주소에 맞게 바꿔 보낸다', async () => {
    const { client, calls } = await start({
      hub: [() => json(200, { items: [summary()], nextCursor: 'next' })],
    });
    const result = await client.listDocuments({
      categoryId: CATEGORY,
      q: ' 한글 &limit=1#% ',
      limit: 50,
      cursor: 'a+b/c=',
    });
    expect(result).toEqual({ ok: true, value: { items: [summary()], nextCursor: 'next' } });
    const url = new URL(calls[0].url, 'https://example.test');
    expect(url.hash).toBe('');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      categoryId: CATEGORY,
      q: '한글 &limit=1#%',
      limit: '50',
      cursor: 'a+b/c=',
    });
  });

  it('토큰은 헤더에만 넣고 쿠키는 보내지 않으며, 읽기와 삭제에는 본문이 없다', async () => {
    const { client, calls, headersOf } = await start({
      hub: [() => json(200, { document: summary(), content: '글' }), () => json(204)],
    });
    expect((await client.getDocument(ID)).ok).toBe(true);
    expect(await client.deleteDocument(ID, 3)).toEqual({ ok: true, value: null });
    expect(calls.map(({ url }) => url)).toEqual([
      `/documents/${ID}`,
      `/documents/${ID}?expectedVersion=3`,
    ]);
    calls.forEach(({ init }, index) => {
      expect(headersOf(index).get('Authorization')).toBe(`Bearer ${tokenOf('a')}`);
      expect(headersOf(index).has('Content-Type')).toBe(false);
      expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error' });
      expect(init.body).toBeUndefined();
    });
  });

  it('만들기에는 받은 키를, 수정에는 보낼 항목과 버전만 넣는다', async () => {
    const { client, calls, headersOf } = await start({
      hub: [() => json(201, summary()), () => json(200, summary({ version: 2 }))],
    });
    await client.createDocument(draft, 'key-1');
    await client.updateDocument(ID, { categoryId: CATEGORY, expectedVersion: 1 });
    expect(headersOf(0).get('Idempotency-Key')).toBe('key-1');
    expect(JSON.parse(String(calls[0].init.body))).toEqual(draft);
    expect(JSON.parse(String(calls[1].init.body))).toEqual({
      categoryId: CATEGORY,
      expectedVersion: 1,
    });
  });

  it('카테고리를 고르지 않은 만들기는 categoryId 항목을 보내지 않는다', async () => {
    const { client, calls } = await start({ hub: [() => json(201, summary())] });
    await client.createDocument({ title: '제목', content: '글' }, 'key-2');
    expect(JSON.parse(String(calls[0].init.body))).toStrictEqual({ title: '제목', content: '글' });
  });

  it.each(['..', '../usage', 'a%2Fb', ''])(
    'UUID가 아닌 번호 %j로는 요청하지 않는다',
    async (id) => {
      const { client, calls } = await start({ hub: [] });
      expect(await client.getDocument(id)).toEqual({ ok: false, error: 'DOCUMENT_NOT_FOUND' });
      expect(await client.deleteCategory(id, 1)).toEqual({
        ok: false,
        error: 'CATEGORY_NOT_FOUND',
      });
      expect(await client.listDocuments({ categoryId: id })).toEqual({
        ok: true,
        value: { items: [], nextCursor: null },
      });
      expect(calls).toHaveLength(0);
    },
  );
});

describe('document hub api: 오류', () => {
  it.each<[number, string, DocumentHubErrorCode]>([
    [400, 'INVALID_REQUEST', 'INVALID_REQUEST'],
    [400, 'INVALID_CURSOR', 'INVALID_CURSOR'],
    [403, 'DEV_AI_NOT_GRANTED', 'DEV_AI_NOT_GRANTED'],
    [403, 'DOCUMENT_HUB_CLOSED', 'DOCUMENT_HUB_CLOSED'],
    // 남의 문서도 없는 문서와 같은 답이 온다.
    [404, 'DOCUMENT_NOT_FOUND', 'DOCUMENT_NOT_FOUND'],
    [409, 'VERSION_CONFLICT', 'VERSION_CONFLICT'],
    [409, 'STORAGE_QUOTA_EXCEEDED', 'STORAGE_QUOTA_EXCEEDED'],
    [413, 'DOCUMENT_TOO_LARGE', 'DOCUMENT_TOO_LARGE'],
    [429, 'RATE_LIMITED', 'RATE_LIMITED'],
    [503, 'TEMPORARILY_UNAVAILABLE', 'TEMPORARILY_UNAVAILABLE'],
    // 쓰기 중단은 반영되지 않은 것이 확실하므로 다시 보내지 않고 그대로 알린다.
    [503, 'WRITES_PAUSED', 'WRITES_PAUSED'],
    // 상태와 코드가 짝이 아니거나 모르는 코드면 뜻을 지어내지 않는다.
    [404, 'NOT_FOUND', 'TEMPORARILY_UNAVAILABLE'],
    [500, 'DOCUMENT_NOT_FOUND', 'TEMPORARILY_UNAVAILABLE'],
    [403, 'constructor', 'TEMPORARILY_UNAVAILABLE'],
    [429, 'OTHER', 'RATE_LIMITED'],
  ])('%i %s 응답을 %s로 읽고 다시 보내지 않는다', async (status, error, expected) => {
    const { client, calls } = await start({ hub: [() => failure(status, error)] });
    expect(await client.updateDocument(ID, { ...draft, expectedVersion: 1 })).toEqual({
      ok: false,
      error: expected,
    });
    expect(calls).toHaveLength(1);
  });

  it.each<[string, Reply]>([
    ['JSON이 아님', () => new Response('<html>', { status: 200 })],
    ['항목이 빠짐', () => json(200, { document: summary({ version: undefined }), content: '' })],
    ['본문 없음', () => json(200)],
  ])('성공 응답의 모양이 다르면 쓰지 않는다: %s', async (_, reply) => {
    const { client } = await start({ hub: [reply] });
    expect(await client.getDocument(ID)).toEqual({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
  });
});

describe('document hub api: 401과 갱신', () => {
  it('갱신 1회 뒤 같은 키로 한 번만 다시 보낸다', async () => {
    const { client, headersOf, refreshes, onEnded } = await start({
      hub: [no, () => json(201, summary())],
    });
    expect((await client.createDocument(draft, 'key-1')).ok).toBe(true);
    expect(refreshes()).toBe(1);
    expect(headersOf(1).get('Authorization')).toBe(`Bearer ${tokenOf('a', 2)}`);
    expect(headersOf(1).get('Idempotency-Key')).toBe('key-1');
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('다시 보낸 것도 401이면 멈춘다', async () => {
    const { client, calls, refreshes } = await start({ hub: [no, no] });
    expect(await client.getUsage()).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect([calls.length, refreshes()]).toEqual([2, 1]);
  });

  it('함께 나간 요청이 모두 401이어도 갱신은 한 번이다', async () => {
    const usage: Reply = () =>
      json(200, { usedPercent: 0, state: 'empty', documentCount: 0, categoryCount: 0 });
    const { client, refreshes } = await start({ hub: [no, no, usage, usage] });
    const results = await Promise.all([client.getUsage(), client.getUsage()]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(refreshes()).toBe(1);
  });

  it('갱신이 거절되면 로그인이 필요하다고 알리되 화면은 끝내지 않는다', async () => {
    const { client, onEnded } = await start({ hub: [no], refresh: () => json(401) });
    expect(await client.createDocument(draft, 'k')).toEqual({
      ok: false,
      error: 'UNAUTHENTICATED',
    });
    expect(onEnded).not.toHaveBeenCalled();
  });

  it.each<[string, Reply, DocumentHubErrorCode]>([
    ['서버 장애', () => json(503), 'TEMPORARILY_UNAVAILABLE'],
    ['응답 유실', lost, 'TEMPORARILY_UNAVAILABLE'],
    ['요청 과다', () => json(429), 'RATE_LIMITED'],
  ])('갱신만 잠시 안 되면 로그인이 풀렸다고 하지 않는다: %s', async (_, refresh, error) => {
    const { client, calls } = await start({ hub: [no], refresh });
    expect(await client.createDocument(draft, 'k')).toEqual({ ok: false, error });
    expect(calls).toHaveLength(1);
  });
});

describe('document hub api: 결과를 모르는 쓰기', () => {
  it('답이 없으면 정한 시간에 끊고 저절로 다시 보내지 않는다', async () => {
    const { client, calls } = await start({ hub: [never], timeoutMs: 20 });
    expect(await client.createDocument(draft, 'k')).toEqual({
      ok: false,
      error: 'TEMPORARILY_UNAVAILABLE',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].init.signal?.aborted).toBe(true);
  });

  it('갱신이 끝나지 않아도 정한 시간에 끊고, 늦게 갱신돼도 보내지 않는다', async () => {
    const late = held();
    const { client, calls } = await start({ hub: [no], refresh: late.reply, timeoutMs: 20 });
    expect((await client.createDocument(draft, 'k')).ok).toBe(false);
    late.give(json(200, { accessToken: tokenOf('a', 2) }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toHaveLength(1);
  });

  it('이미 반영됐는지 읽어 확인하는 시간도 같은 상한에 든다', async () => {
    const slowConflict: Reply = () =>
      new Promise((resolve) => setTimeout(() => resolve(failure(409, 'VERSION_CONFLICT')), 200));
    const { client, calls } = await start({ hub: [lost, slowConflict, never], timeoutMs: 300 });
    const change = { ...draft, expectedVersion: 1 };
    await client.updateDocument(ID, change);
    const started = performance.now();
    expect((await client.updateDocument(ID, change)).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(450);
    expect(calls).toHaveLength(3);
  });

  it('응답을 못 받은 삭제를 다시 눌러 없다고 오면 지워진 것으로 본다', async () => {
    const gone: Reply = () => failure(404, 'DOCUMENT_NOT_FOUND');
    const { client } = await start({ hub: [lost, gone, gone] });
    expect((await client.deleteDocument(ID, 1)).ok).toBe(false);
    expect(await client.deleteDocument(ID, 1)).toEqual({ ok: true, value: null });
    // 앞의 결과를 알고 있을 때의 404는 그대로 알린다.
    expect(await client.deleteDocument(ID, 1)).toEqual({ ok: false, error: 'DOCUMENT_NOT_FOUND' });
  });

  it.each([
    ['반영돼 있으면 저장된 것으로 본다', '글', true],
    ['그사이 다른 글로 바뀌었으면 충돌로 알린다', '남이 고친 글', false],
  ])('응답을 못 받은 수정을 다시 누르면 읽어서 확인한다: %s', async (_, content, ok) => {
    const { client } = await start({
      hub: [
        lost,
        () => failure(409, 'VERSION_CONFLICT'),
        () => json(200, { document: summary({ version: 2 }), content }),
      ],
    });
    const change = { ...draft, expectedVersion: 1 };
    expect((await client.updateDocument(ID, change)).ok).toBe(false);
    expect(await client.updateDocument(ID, change)).toEqual(
      ok ? { ok: true, value: summary({ version: 2 }) } : { ok: false, error: 'VERSION_CONFLICT' },
    );
  });
});

describe('document hub api: 계정', () => {
  it('로그아웃하면 끝나고, 늦게 온 응답을 버리며, 더 요청하지 않는다', async () => {
    const late = held();
    const { client, auth, calls, onEnded } = await start({ hub: [late.reply] });
    const pending = client.getDocument(ID);
    await auth.logout();
    late.give(json(200, { document: summary(), content: '앞 계정의 글' }));
    expect(await pending).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect((await client.getUsage()).ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('로그아웃 없이 다른 계정으로 바뀌어도 앞 계정의 응답을 버린다', async () => {
    const late = held();
    const { client, login, calls, onEnded } = await start({ hub: [late.reply] });
    const pending = client.getDocument(ID);
    await login('b');
    late.give(json(200, { document: summary(), content: '앞 계정의 글' }));
    expect(await pending).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(onEnded).toHaveBeenCalledTimes(1);
    await client.createDocument(draft, 'k');
    expect(calls).toHaveLength(1);
  });

  it('갱신으로 다른 계정이 되면 쓰던 글을 그 계정으로 보내지 않는다', async () => {
    const { client, calls, onEnded } = await start({
      hub: [no],
      refresh: () => json(200, { accessToken: tokenOf('b') }),
    });
    expect(await client.createDocument(draft, 'k')).toEqual({
      ok: false,
      error: 'UNAUTHENTICATED',
    });
    expect(calls).toHaveLength(1);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Reply, string, number]>([
    ['같은 계정', () => json(200, { accessToken: tokenOf('a', 3) }), 'resumed', 0],
    ['다른 계정', () => json(200, { accessToken: tokenOf('b') }), 'ended', 1],
    ['계정을 알 수 없음', () => json(200, { accessToken: 'opaque' }), 'ended', 1],
    ['아직 로그인 전', () => json(401), 'signed_out', 0],
    ['서버 장애', () => json(503), 'unavailable', 0],
  ])('로그인이 풀린 뒤 이어 가기: %s', async (_, again, expected, ends) => {
    let round = 0;
    const { client, resume, onEnded } = await start({
      hub: [no, () => json(201, summary())],
      refresh: () => (round++ === 0 ? json(401) : again()),
    });
    await client.createDocument(draft, 'k');
    expect(await resume()).toBe(expected);
    expect(onEnded).toHaveBeenCalledTimes(ends);
    expect((await client.createDocument(draft, 'k')).ok).toBe(expected === 'resumed');
  });
});

// 새로고침 뒤처럼 메모리 로그인이 없는 연결(RPL-633). 처음 요청이 갱신 쿠키로 한 번 되살린다.
describe('document hub api: 처음 열 때의 복구', () => {
  const listed = () => json(200, { items: [], nextCursor: null });
  const usage = () =>
    json(200, { usedPercent: 0, state: 'empty', documentCount: 0, categoryCount: 0 });
  const restored = () => json(200, { accessToken: tokenOf('a', 2) });

  interface Fresh {
    hub?: Reply[];
    refresh: Reply;
    restoreOnStart?: boolean;
    canRestore?: () => boolean;
  }

  function fresh({ hub = [], refresh, restoreOnStart, canRestore }: Fresh) {
    const calls: string[] = [];
    let refreshes = 0;
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(DEVAI_AUTH_PATHS.refresh)) {
        refreshes += 1;
        return refresh();
      }
      if (!url.startsWith(HUB)) return json(204);
      calls.push(url);
      const reply = hub[calls.length - 1];
      if (!reply) throw new Error('unexpected request');
      return reply();
    }) as typeof fetch;
    const auth = createDevAiAuthClient({
      origin: APPROVED_BETA_API_ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl,
    });
    const session = createDocumentHubSession({
      origin: APPROVED_BETA_API_ORIGIN,
      auth,
      fetchImpl,
      restoreOnStart,
      canRestore,
    });
    return { ...session, calls, refreshes: () => refreshes };
  }

  it('갱신 쿠키가 있으면 동시에 온 요청들이 갱신을 한 번만 하고 결과를 함께 받는다', async () => {
    const session = fresh({ hub: [listed, usage], refresh: restored });
    const [list, meter] = await Promise.all([
      session.client.listDocuments({ limit: 20 }),
      session.client.getUsage(),
    ]);
    expect(list.ok).toBe(true);
    expect(meter.ok).toBe(true);
    expect(session.refreshes()).toBe(1);
  });

  it('갱신 쿠키가 없으면 로그인이 필요하다고 답하고, 갱신은 한 번만 시도한다', async () => {
    const session = fresh({ refresh: () => failure(401, 'UNAUTHENTICATED') });
    const [a, b] = await Promise.all([
      session.client.listDocuments({ limit: 20 }),
      session.client.getUsage(),
    ]);
    expect(a).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(b).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(session.refreshes()).toBe(1);
    expect(session.calls).toEqual([]);
  });

  it('로그아웃 뒤 다시 시작하는 연결은 갱신 쿠키로 되살리지 않는다', async () => {
    const session = fresh({ refresh: restored, restoreOnStart: false });
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'UNAUTHENTICATED',
    });
    expect(session.refreshes()).toBe(0);
    expect(session.calls).toEqual([]);
  });

  it('복구가 잠깐 안 되면(5xx, 연결 끊김) 로그인 필요가 아니라 다시 불러올 수 있는 오류를 주고, 다음 요청이 다시 복구한다', async () => {
    let answer: Reply = () => failure(503, 'TEMPORARILY_UNAVAILABLE');
    const session = fresh({ hub: [listed], refresh: () => answer() });
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'TEMPORARILY_UNAVAILABLE',
    });
    answer = lost;
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'TEMPORARILY_UNAVAILABLE',
    });
    answer = restored;
    expect((await session.client.listDocuments({ limit: 20 })).ok).toBe(true);
    expect(session.refreshes()).toBe(3);
  });

  it('복구가 429로 막혔으면 잠시 뒤의 시도라는 뜻으로 알린다', async () => {
    const session = fresh({ refresh: () => failure(429, 'RATE_LIMITED') });
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'RATE_LIMITED',
    });
  });

  it('로그아웃이 진행 중이거나 실패한 상태에서는 갱신 쿠키로 되살리지 않는다', async () => {
    const session = fresh({ refresh: restored, canRestore: () => false });
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'UNAUTHENTICATED',
    });
    expect(session.refreshes()).toBe(0);
    expect(session.calls).toEqual([]);
  });

  it('복구를 기다리는 사이 로그아웃이 시작되면 복구 결과를 쓰지 않는다', async () => {
    let open = true;
    const gate = held();
    const session = fresh({ hub: [listed], refresh: gate.reply, canRestore: () => open });
    const pending = session.client.listDocuments({ limit: 20 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    open = false;
    gate.give(restored());
    expect(await pending).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(await session.client.getUsage()).toEqual({ ok: false, error: 'UNAUTHENTICATED' });
    expect(session.calls).toEqual([]);
  });

  it('처음부터 로그인이 있었던 연결은 나중에 토큰이 없어져도 갱신 쿠키로 되살리지 않는다', async () => {
    let token: string | null = tokenOf('a', 1);
    let restores = 0;
    const auth: HubAuth = {
      getAccessToken: () => token,
      refreshSession: async () => false,
      getRefreshIssue: () => null,
      restoreSession: async () => {
        restores += 1;
        return false;
      },
      subscribe: () => () => {},
    };
    const session = createDocumentHubSession({
      origin: APPROVED_BETA_API_ORIGIN,
      auth,
      fetchImpl: (async () => {
        throw new Error('no request expected');
      }) as typeof fetch,
    });
    token = null;
    expect(await session.client.listDocuments({ limit: 20 })).toEqual({
      ok: false,
      error: 'UNAUTHENTICATED',
    });
    expect(restores).toBe(0);
  });
});
