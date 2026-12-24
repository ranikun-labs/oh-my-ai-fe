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

describe('document hub screens on the api', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('saves and reads back through the api', async () => {
    const { state } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '새 글');
    type('내용', '안녕');
    press('저장하기');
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
    press('저장하기');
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
    press('저장하기');
    expect(await screen.findByRole('heading', { level: 1, name: '쓰던 글' })).toBeVisible();
    expect(await hubs.a.getUsage()).toMatchObject({ value: { documentCount: 2 } });
  });

  it('starts over for another account and never saves the old text there', async () => {
    const { state, hubs } = await open('/documents/new', 1);
    await screen.findByLabelText('제목');
    type('제목', '앞 계정의 글');
    state.valid = null;
    state.refreshOpen = false;
    press('저장하기');
    await screen.findByRole('link', { name: '새 탭에서 로그인하기' });
    state.account = 'b';
    state.refreshOpen = true;
    press('이어서 쓰기');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'AI가 써 준 글, 여기에 모아 두세요' }),
    ).toBeVisible();
    expect(screen.getByLabelText('제목')).toHaveValue('');
    expect(await hubs.b.getUsage()).toMatchObject({ value: { documentCount: 0 } });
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
