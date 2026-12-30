import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';
import { createMockDocumentHub } from '@/lib/document-hub/mock';
import type { DocumentHubClient, HubResult } from '@/lib/document-hub/types';

import { ApiDocumentHub } from './ApiDocumentHub';

// 화면, 실제 인증 클라이언트, API 연결 코드를 가짜 서버에 이어 본다. 실제 네트워크 요청은 나가지 않는다.
const BASE = '/api/v1/document-hub';
const tokenOf = (sub: string, n: number) => `h.${btoa(JSON.stringify({ sub, n }))}.s`;
const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const statusOf = (error: string) =>
  error.endsWith('NOT_FOUND') ? 404 : error === 'TEMPORARILY_UNAVAILABLE' ? 503 : 409;

function ask(
  hub: DocumentHubClient,
  method: string,
  url: URL,
  init: RequestInit,
): Promise<HubResult<unknown>> {
  const [, kind, id = ''] = url.pathname.slice(BASE.length).split('/');
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const key = new Headers(init.headers).get('Idempotency-Key') ?? '';
  if (kind === 'usage') return hub.getUsage();
  if (kind === 'categories')
    return method === 'POST' ? hub.createCategory(body.name, key) : hub.listCategories();
  if (method === 'POST') return hub.createDocument(body, key);
  if (method === 'PATCH') return hub.updateDocument(id, body);
  if (id) return hub.getDocument(id);
  return hub.listDocuments({
    limit: Number(url.searchParams.get('limit') ?? 20),
    cursor: url.searchParams.get('cursor') ?? undefined,
  });
}

function fakeServer() {
  const hubs = { a: createMockDocumentHub('empty'), b: createMockDocumentHub('empty') };
  const state = {
    account: 'a' as keyof typeof hubs,
    // 서버가 지금 받아 주는 토큰. null이면 모두 401이다.
    valid: null as string | null,
    refreshOpen: true,
    // 다음 쓰기는 반영하되 답을 잃는다.
    loseNextWrite: false,
    // 값이 있으면 다음 쓰기의 답을 이것이 끝날 때까지 미룬다.
    holdNextWrite: null as Promise<void> | null,
    calls: [] as string[],
  };
  let issued = 0;
  const issue = () => {
    issued += 1;
    state.valid = tokenOf(state.account, issued);
    return json(200, { accessToken: state.valid });
  };
  const fetchImpl = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    if (url.pathname === DEVAI_AUTH_PATHS.login) return issue();
    if (url.pathname === DEVAI_AUTH_PATHS.refresh) return state.refreshOpen ? issue() : json(401);
    if (!url.pathname.startsWith(BASE)) return json(204);
    state.calls.push(`${method} ${url.pathname.slice(BASE.length)}${url.search}`);
    const sent = new Headers(init.headers).get('Authorization');
    if (state.valid === null || sent !== `Bearer ${state.valid}`)
      return json(401, { error: 'UNAUTHENTICATED' });
    const result = await ask(hubs[state.account], method, url, init);
    if (state.loseNextWrite && method !== 'GET') {
      state.loseNextWrite = false;
      throw new TypeError('connection lost');
    }
    if (state.holdNextWrite && method !== 'GET') {
      const hold = state.holdNextWrite;
      state.holdNextWrite = null;
      await hold;
    }
    return result.ok
      ? json(method === 'POST' ? 201 : 200, result.value)
      : json(statusOf(result.error), { error: result.error });
  };
  return { state, hubs, fetchImpl: fetchImpl as typeof fetch };
}

async function open(path: string, documents: number) {
  const server = fakeServer();
  const made = await server.hubs.a.createCategory('업무', 'c');
  if (!made.ok) throw new Error('not created');
  let lastId = '';
  for (let n = 1; n <= documents; n += 1) {
    const draft = { title: `글 ${n}`, categoryId: made.value.id, content: '본문' };
    const saved = await server.hubs.a.createDocument(draft, `d${n}`);
    if (saved.ok) lastId = saved.value.id;
  }
  vi.stubGlobal('fetch', server.fetchImpl);
  const auth = createDevAiAuthClient({
    origin: APPROVED_BETA_API_ORIGIN,
    enabled: true,
    paths: DEVAI_AUTH_PATHS,
  });
  const login = (account: 'a' | 'b') => {
    server.state.account = account;
    return auth.login({ loginId: 'synthetic', password: 'synthetic' });
  };
  await login('a');
  render(
    <MemoryRouter initialEntries={[path.replace(':last', lastId)]}>
      <Routes>
        <Route
          path="/documents/*"
          element={<ApiDocumentHub origin={APPROVED_BETA_API_ORIGIN} auth={auth} />}
        />
      </Routes>
    </MemoryRouter>,
  );
  return { ...server, auth, login };
}
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
// 계정 화면을 새로 열면 첫 저장 때 안내를 한 번 확인한다. 이미 확인했으면 바로 저장된다.
const save = () => {
  press('저장하기');
  if (screen.queryByRole('button', { name: '확인하고 저장하기' })) press('확인하고 저장하기');
};

describe('document hub screens on the api', () => {
  // 저장 안내 확인은 브라우저 저장소에 남는다(RPL-633). 시험끼리 섞이지 않게 매번 새 브라우저처럼 비운다.
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('saves and reads back through the api', async () => {
    const { state } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '새 글');
    type('내용', '안녕');
    save();
    expect(await screen.findByRole('heading', { level: 1, name: '새 글' })).toBeVisible();
    expect(state.calls.filter((call) => call.startsWith('POST'))).toEqual(['POST /documents']);
  });

  it('keeps the text when the sign-in ends and saves it after signing in again', async () => {
    const { state, hubs } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '쓰던 글');
    type('내용', '남아야 하는 글');
    state.valid = null;
    state.refreshOpen = false;
    save();
    const link = await screen.findByRole('link', { name: '새 탭에서 로그인하기' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByLabelText('내용')).toHaveValue('남아야 하는 글');
    expect(screen.getByRole('button', { name: '내 글 복사하기' })).toBeVisible();

    press('이어서 쓰기');
    expect(await screen.findByText(/아직 로그인되지 않았어요/)).toBeVisible();
    // 새 탭에서 같은 계정으로 로그인했다.
    state.refreshOpen = true;
    press('이어서 쓰기');
    expect(await screen.findByText(/다시 로그인했어요/)).toBeVisible();
    save();
    expect(await screen.findByRole('heading', { level: 1, name: '쓰던 글' })).toBeVisible();
    expect(await hubs.a.getUsage()).toMatchObject({ value: { documentCount: 2 } });
  });

  // 다른 탭에서 b로 로그인했다. 이 탭의 토큰은 이제 거절되고, 갱신하면 b의 토큰이 온다.
  function switchElsewhere(state: Awaited<ReturnType<typeof open>>['state']) {
    state.account = 'b';
    state.valid = null;
  }

  it('keeps only my text when a save finds another account, until I close it', async () => {
    const { state, hubs } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '앞 계정의 글');
    type('내용', '잃으면 안 되는 글');
    switchElsewhere(state);
    save();
    expect(await screen.findByText('다른 계정으로 바뀌어 저장할 수 없어요.')).toBeVisible();
    expect(screen.getByLabelText('내용')).toHaveValue('잃으면 안 되는 글');
    // 사라진 저장 단추 대신 안내로 초점이 가고, 다음 순서가 복사 단추다.
    const box = screen.getByRole('alert');
    const copy = screen.getByRole('button', { name: '내 글 복사하기' });
    await waitFor(() => expect(box).toHaveFocus());
    expect(box).toHaveTextContent(
      '쓰던 글은 이 화면에만 남아 있어요. 먼저 복사해 주세요. 닫으면 글이 사라지고, 지금 로그인한 계정의 문서 허브가 열려요.',
    );
    expect(box.querySelector('button, a, input, textarea')).toBe(copy);
    expect(screen.queryByText(/저장하면/)).toBeNull();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    fireEvent.click(copy);
    expect(await screen.findByText('글을 복사했어요.')).toBeVisible();
    expect(writeText).toHaveBeenCalledWith('앞 계정의 글\n\n잃으면 안 되는 글');
    // 저장할 길도, 앞 계정의 목록과 카테고리도 남지 않는다.
    expect(screen.queryByRole('button', { name: /저장/ })).toBeNull();
    fireEvent.submit(screen.getByLabelText('내용').closest('form')!);
    expect(screen.queryByText(/글 1/)).toBeNull();
    expect(screen.queryByText('업무')).toBeNull();
    expect(await hubs.b.getUsage()).toMatchObject({ value: { documentCount: 0 } });

    press('닫기');
    press('버리고 나가기');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'AI가 써 준 글, 여기에 모아 두세요' }),
    ).toBeVisible();
    expect(screen.getByLabelText('제목')).toHaveValue('');
    expect(await hubs.b.getUsage()).toMatchObject({
      value: { documentCount: 0, categoryCount: 0 },
    });
  });

  it('keeps the first text too when making a category finds another account', async () => {
    const { state, hubs } = await open('/documents', 0);
    await screen.findByLabelText('제목');
    type('내용', '첫 글');
    press('카테고리 관리');
    type('새 카테고리', '여행');
    switchElsewhere(state);
    press('만들기');
    press('확인하고 저장하기');
    expect(await screen.findByText('다른 계정으로 바뀌어 저장할 수 없어요.')).toBeVisible();
    expect(screen.queryByLabelText('새 카테고리')).toBeNull();
    expect(screen.getByLabelText('내용')).toHaveValue('첫 글');
    press('닫기');
    press('버리고 나가기');
    await waitFor(() => expect(screen.getByLabelText('내용')).toHaveValue(''));
    expect(screen.getByRole('button', { name: '저장하기' })).toBeEnabled();
    expect(await hubs.b.getUsage()).toMatchObject({ value: { categoryCount: 0 } });
  });

  it('does not send my earlier search to the new account', async () => {
    const { state } = await open('/documents', 2);
    await screen.findByText('글 1');
    type('제목으로 찾기', '글 2');
    await waitFor(() => expect(screen.queryByText('글 1')).toBeNull());
    const before = state.calls.length;
    switchElsewhere(state);
    fireEvent.click(await screen.findByRole('link', { name: /글 2/ }));
    expect(
      await screen.findByText('다른 계정으로 로그인되어 문서 허브를 새로 시작했어요.'),
    ).toBeVisible();
    const later = state.calls.slice(before).filter((call) => call.startsWith('GET /documents'));
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((call) => !call.includes('q='))).toBe(true);
  });

  it('says so and starts over when nothing was being written', async () => {
    const { state } = await open('/documents/:last', 2);
    await screen.findByRole('heading', { level: 1, name: '글 2' });
    switchElsewhere(state);
    fireEvent.click(screen.getByRole('link', { name: '← 문서 목록' }));
    expect(
      await screen.findByText('다른 계정으로 로그인되어 문서 허브를 새로 시작했어요.'),
    ).toBeVisible();
    expect(screen.queryByText(/글 [12]/)).toBeNull();
  });

  it('continues the same new document when only the answer was lost', async () => {
    const { state, hubs } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '하나여야 하는 글');
    type('내용', '첫 글');
    state.loseNextWrite = true;
    save();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      '저장됐는지 확인하지 못했어요. 쓴 글은 이 화면에 그대로 있어요.',
    );
    expect(alert).toHaveTextContent(
      '잠시 뒤 이 화면에서 다시 저장해 주세요. 이미 저장됐는지는 Dev AI가 먼저 확인해요.',
    );
    press('취소');
    expect(screen.getByRole('dialog')).toHaveTextContent(
      '이미 저장됐을 수도 있어요. 나간 뒤 목록을 확인해 주세요. 저장되지 않았다면 이 글은 사라져요.',
    );
    press('계속 쓰기');
    type('내용', '고친 글');
    save();
    expect(await screen.findByText('저장했어요.')).toBeVisible();
    expect(await screen.findByText('고친 글', { selector: '.dh-body p' })).toBeVisible();
    expect(await hubs.a.getUsage()).toMatchObject({ value: { documentCount: 2 } });
  });

  it.each([
    ['새 문서', '/documents/new', 'POST /documents'],
    ['있던 문서', '/documents/:last/edit', 'PATCH /documents/'],
  ])('starts no new write after I discard the text: %s', async (_, path, resent) => {
    const { state, hubs } = await open(path, 1);
    await screen.findByLabelText('내용');
    type('제목', '확인할 글');
    type('내용', '앞서 보낸 글');
    state.loseNextWrite = true;
    save();
    await screen.findByText(/저장됐는지 확인하지 못했어요/);
    type('내용', '버린 글');
    let release = () => {};
    state.holdNextWrite = new Promise((resolve) => (release = resolve));
    state.calls.length = 0;
    save();
    await waitFor(() => expect(state.holdNextWrite).toBeNull());
    press('취소');
    press('버리고 나가기');
    await waitFor(() => expect(screen.queryByLabelText('내용')).toBeNull());
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    // 이미 떠난 확인 요청 하나뿐이다.
    const writes = state.calls.filter((call) => !call.startsWith('GET'));
    expect(writes).toEqual([expect.stringContaining(resent)]);
    const listed = await hubs.a.listDocuments({ limit: 50 });
    const ids = listed.ok ? listed.value.items.map((item) => item.id) : [];
    const contents = await Promise.all(ids.map((id) => hubs.a.getDocument(id)));
    expect(contents.map((found) => found.ok && found.value.content)).toContain('앞서 보낸 글');
    expect(contents.map((found) => found.ok && found.value.content)).not.toContain('버린 글');
  });

  it('does not call my own lost save a conflict', async () => {
    const { state } = await open('/documents/:last/edit', 1);
    await screen.findByLabelText('내용');
    type('내용', '둘째 글');
    state.loseNextWrite = true;
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요.');
    type('내용', '셋째 글');
    save();
    expect(await screen.findByText('저장했어요.')).toBeVisible();
    // 알림은 서버가 성공을 돌려준 뒤 바로 뜨고, 읽기 칸의 본문은 그 뒤에 다시 읽어 채운다(RPL-633).
    expect(await screen.findByText('셋째 글', { selector: '.dh-body p' })).toBeVisible();
  });

  it('clears the documents when I sign out or switch accounts', async () => {
    const { auth, login } = await open('/documents/:last', 2);
    await screen.findByRole('heading', { level: 1, name: '글 2' });
    await act(async () => void (await auth.logout()));
    expect(await screen.findByText('로그인하면 볼 수 있어요')).toBeVisible();
    expect(screen.queryByText(/글 [12]/)).toBeNull();
    await act(async () => void (await login('b')));
    expect(await screen.findByLabelText('제목')).toHaveValue('');
    expect(screen.queryByText(/글 [12]/)).toBeNull();
  });

  it('says a document is missing when it belongs to someone else', async () => {
    await open('/documents/0b7c1f52-6a51-4c39-9d0e-1f2a3b4c5d6e', 1);
    expect(await screen.findByText(/문서를 찾을 수 없어요/)).toBeVisible();
  });

  it('rereads the opened pages in as few requests as it can', async () => {
    const { state } = await open('/documents', 65);
    await screen.findByRole('link', { name: /글 65/ });
    const shown = () => screen.getAllByRole('link', { name: /글 \d+/ }).length;
    for (const count of [40, 60]) {
      fireEvent.click(await screen.findByRole('button', { name: /더 보기/ }));
      await waitFor(() => expect(shown()).toBe(count));
    }
    fireEvent.click(screen.getByRole('link', { name: /글 30/ }));
    await screen.findByRole('heading', { level: 1, name: '글 30' });
    state.calls.length = 0;
    fireEvent.click(screen.getByRole('link', { name: '← 문서 목록' }));
    const limits = () =>
      state.calls.flatMap((call) => /^GET \/documents\?limit=(\d+)/.exec(call)?.[1] ?? []);
    await waitFor(() => expect(limits()).toEqual(['50', '10']));
    await waitFor(() => expect(shown()).toBe(60));
  });
});

// 새로고침 뒤에는 메모리의 Access가 없고 갱신 쿠키만 남는다(RPL-633). 서버는 지금 토큰을 하나도 받지 않는다.
describe('document hub after a page reload (RPL-633)', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  async function reloaded(refreshOpen: boolean) {
    const server = fakeServer();
    const made = await server.hubs.a.createCategory('업무', 'c');
    if (!made.ok) throw new Error('not created');
    await server.hubs.a.createDocument(
      { title: '글 1', categoryId: made.value.id, content: '본문' },
      'd1',
    );
    server.state.valid = null;
    server.state.refreshOpen = refreshOpen;
    let refreshes = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (new URL(String(input)).pathname === DEVAI_AUTH_PATHS.refresh) refreshes += 1;
      return server.fetchImpl(input, init);
    });
    const auth = createDevAiAuthClient({
      origin: APPROVED_BETA_API_ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
    });
    render(
      <MemoryRouter initialEntries={['/documents']}>
        <Routes>
          <Route
            path="/documents/*"
            element={<ApiDocumentHub origin={APPROVED_BETA_API_ORIGIN} auth={auth} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    // 복구를 기다리는 동안에는 로그인 안내를 보이지 않는다.
    expect(screen.queryByText('로그인하면 볼 수 있어요')).toBeNull();
    return { server, refreshes: () => refreshes };
  }

  it('restores the sign-in from the refresh cookie once and shows the documents', async () => {
    const { refreshes } = await reloaded(true);
    expect(await screen.findByText('글 1')).toBeVisible();
    expect(screen.queryByText('로그인하면 볼 수 있어요')).toBeNull();
    expect(refreshes()).toBe(1);
  });

  it('asks for sign-in when the refresh cookie is gone, with one refresh attempt', async () => {
    const { refreshes } = await reloaded(false);
    expect(await screen.findByText('로그인하면 볼 수 있어요')).toBeVisible();
    expect(refreshes()).toBe(1);
  });
});
