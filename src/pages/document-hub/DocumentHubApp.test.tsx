import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createMockDocumentHub, type MockScenario } from '@/lib/document-hub/mock';
import type { DocumentHubClient } from '@/lib/document-hub/types';

import { usageText } from './copy';
import { DocumentHubApp } from './DocumentHubApp';

function open(client: DocumentHubClient, path = '/documents') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/documents/*" element={<DocumentHubApp client={client} />} />
      </Routes>
    </MemoryRouter>,
  );
}
const start = (scenario: MockScenario) => {
  const client = createMockDocumentHub(scenario);
  return { client, ...open(client) };
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const follow = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('link', { name }));

describe('document hub screens', () => {
  it('shows usage as a percentage only', async () => {
    const { container } = start('normal');
    expect(await screen.findByText('42% 사용 중')).toBeVisible();
    await screen.findByText('1월 고객 설문 정리');
    expect(container.textContent).not.toMatch(/\d\s*(바이트|[KMG]i?B)/i);
    const counts = { documentCount: 1, categoryCount: 1 };
    expect(usageText({ usedPercent: 0, state: 'normal', ...counts })).toBe('1% 미만 사용 중');
  });

  it('searches titles and filters by category', async () => {
    start('normal');
    await screen.findByText('1월 고객 설문 정리');
    type('제목으로 찾기', '회의');
    await waitFor(() => expect(screen.queryByText('1월 고객 설문 정리')).toBeNull());
    expect(await screen.findByText('주간 회의 메모')).toBeVisible();
    press(/^여행/);
    expect(await screen.findByText('찾는 문서가 없어요')).toBeVisible();
    press('검색어 지우기');
    expect(await screen.findByText('제주 3박 4일 일정')).toBeVisible();
  });

  it('loads more documents and keeps the ones already shown', async () => {
    const real = createMockDocumentHub('normal');
    open({ ...real, listDocuments: (query) => real.listDocuments({ ...query, limit: 4 }) });
    await screen.findByText('1월 고객 설문 정리');
    press('더 보기');
    expect(await screen.findByText('이사 전에 확인할 것')).toBeVisible();
    expect(screen.getByText('1월 고객 설문 정리')).toBeVisible();
    expect(screen.queryByRole('button', { name: '더 보기' })).toBeNull();
  });

  it('creates the default category with the first document', async () => {
    const { client } = start('empty');
    await screen.findByText('첫 문서를 만들어 보세요');
    await follow('새 문서');
    expect(await screen.findByText(/‘내 문서’ 카테고리를 만들어/)).toBeVisible();
    type('제목', '첫 글');
    type('내용', '안녕');
    press('저장하기');
    expect(await screen.findByRole('heading', { level: 1, name: '첫 글' })).toBeVisible();
    expect(screen.getByText('저장했어요.')).toHaveAttribute('role', 'status');
    expect(await client.listCategories()).toMatchObject({
      value: { items: [{ name: '내 문서', documentCount: 1 }] },
    });
  });

  it('asks for a title before saving', async () => {
    open(createMockDocumentHub('normal'), '/documents/new');
    await screen.findByLabelText('제목');
    press('저장하기');
    expect(screen.getByRole('alert')).toHaveTextContent('제목을 입력해 주세요.');
    expect(screen.getByLabelText('제목')).toHaveFocus();
  });

  it('retries a failed save with the same key and keeps the text', async () => {
    const real = createMockDocumentHub('normal');
    const createDocument = vi
      .fn(real.createDocument)
      .mockResolvedValueOnce({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
    open({ ...real, createDocument }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '다시');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 연결이 어려워요');
    expect(screen.getByLabelText('제목')).toHaveValue('다시');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '다시' });
    expect(createDocument.mock.calls[1][1]).toBe(createDocument.mock.calls[0][1]);
  });

  it('stops a new document before writing when storage is full', async () => {
    start('full');
    expect(await screen.findByText('저장 공간이 가득 찼어요.')).toBeVisible();
    expect(screen.getByRole('button', { name: '새 문서' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: '새 문서' })).toBeNull();
  });

  it('locks the fields while saving and unlocks them after a failure', async () => {
    const real = createMockDocumentHub('normal');
    let finish = () => {};
    const createDocument: DocumentHubClient['createDocument'] = () =>
      new Promise((resolve) => {
        finish = () => resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
      });
    open({ ...real, createDocument }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '저장 중');
    press('저장하기');
    await screen.findByRole('button', { name: '저장하고 있어요' });
    expect(screen.getByLabelText('제목')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('내용')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('카테고리')).toBeDisabled();
    await waitFor(() => {
      finish();
      expect(screen.getByRole('alert')).toBeVisible();
    });
    expect(screen.getByLabelText('제목')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('내용')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('카테고리')).toBeEnabled();
  });

  it('previews the text and keeps what was written', async () => {
    open(createMockDocumentHub('normal'), '/documents/new');
    const text = await screen.findByLabelText('내용');
    press('미리보기');
    expect(screen.getByRole('region', { name: '미리보기' })).toHaveTextContent(
      '아직 내용이 없어요',
    );
    press('이어서 쓰기');
    type('내용', '## 큰 제목\n\n- [ ] 할 일');
    press('미리보기');
    expect(await screen.findByRole('heading', { level: 3, name: '큰 제목' })).toBeVisible();
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(text).not.toBeVisible();
    press('이어서 쓰기');
    expect(screen.getByLabelText('내용')).toBe(text);
    expect(text).toBeVisible();
    expect(text).toHaveValue('## 큰 제목\n\n- [ ] 할 일');
  });

  it('unlocks and explains when saving throws', async () => {
    const real = createMockDocumentHub('normal');
    const createDocument = vi.fn(real.createDocument).mockRejectedValueOnce(new Error('x'));
    open({ ...real, createDocument }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '예외');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 연결이 어려워요');
    expect(screen.getByLabelText('제목')).not.toHaveAttribute('readonly');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '예외' });
    expect(createDocument.mock.calls[1][1]).toBe(createDocument.mock.calls[0][1]);
  });

  it('unlocks and explains when deleting or a category change throws', async () => {
    const real = createMockDocumentHub('normal');
    const failing = () => Promise.reject(new Error('x'));
    open({ ...real, deleteDocument: failing, createCategory: failing });
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    type('새 카테고리', '레시피');
    press('만들기');
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 연결이 어려워요');
    expect(screen.getByRole('button', { name: '만들기' })).toBeEnabled();
    press('닫기');
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    press('삭제');
    press('삭제하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 연결이 어려워요');
    expect(screen.getByRole('button', { name: '삭제하기' })).toBeEnabled();
  });

  it('shows a retry screen when loading throws', async () => {
    const real = createMockDocumentHub('normal');
    open({ ...real, getUsage: () => Promise.reject(new Error('x')) });
    expect(await screen.findByRole('heading', { name: '불러오지 못했어요' })).toBeVisible();
  });

  it('really creates a category again after the same name was deleted', async () => {
    const { client } = start('normal');
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    type('새 카테고리', '레시피');
    press('만들기');
    fireEvent.click(await screen.findByRole('button', { name: '레시피 삭제' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '삭제하기' })).toBeEnabled());
    press('삭제하기');
    await screen.findByLabelText('새 카테고리');
    await waitFor(() => expect(screen.queryByRole('button', { name: '레시피 삭제' })).toBeNull());
    type('새 카테고리', '레시피');
    press('만들기');
    expect(await screen.findByRole('button', { name: '레시피 삭제' })).toBeVisible();
    expect(await client.getUsage()).toMatchObject({ value: { categoryCount: 5 } });
  });

  it('retries a failed category with the same key', async () => {
    const real = createMockDocumentHub('normal');
    const createCategory = vi
      .fn(real.createCategory)
      .mockResolvedValueOnce({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
    open({ ...real, createCategory });
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    type('새 카테고리', '레시피');
    press('만들기');
    await screen.findByRole('alert');
    press('만들기');
    await screen.findByRole('button', { name: '레시피 삭제' });
    expect(createCategory.mock.calls[1][1]).toBe(createCategory.mock.calls[0][1]);
  });

  it('keeps the text when a save runs out of storage', async () => {
    open(createMockDocumentHub('full'), '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '더 쓰기');
    type('내용', '남아 있어야 해요');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장 공간이 부족해서');
    expect(screen.getByLabelText('내용')).toHaveValue('남아 있어야 해요');
  });

  it('does not overwrite a document changed elsewhere and can save mine as new', async () => {
    const { client } = start('conflict');
    await follow(/주간 회의 메모/);
    await follow('수정');
    await screen.findByLabelText('제목');
    type('제목', '내가 고친 메모');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('다른 곳에서 먼저 수정됐어요.');
    press('새 문서로 저장하기');
    await screen.findByRole('heading', { level: 1, name: '내가 고친 메모' });
    const list = await client.listDocuments({});
    const titles = list.ok ? list.value.items.map((item) => item.title) : [];
    expect(titles).toEqual(expect.arrayContaining(['내가 고친 메모', '주간 회의 메모']));
  });

  it('loads the latest text on request after a conflict', async () => {
    start('conflict');
    await follow(/주간 회의 메모/);
    await follow('수정');
    await screen.findByLabelText('제목');
    type('내용', '내 글');
    press('저장하기');
    await screen.findByRole('alert');
    press('최신 글 불러오기');
    await waitFor(() =>
      expect(screen.getByLabelText<HTMLTextAreaElement>('내용').value).toContain('다른 기기에서'),
    );
  });

  it('moves and then deletes a document after a warning', async () => {
    const { client } = start('normal');
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    press('이동');
    fireEvent.click(screen.getByLabelText('여행'));
    press('옮기기');
    expect(await screen.findByText('문서를 옮겼어요.')).toBeVisible();
    expect(await screen.findByText(/^여행 · 오늘 수정/)).toBeVisible();
    press('삭제');
    const dialog = screen.getByRole('dialog', { name: '이 문서를 삭제할까요?' });
    expect(dialog).toHaveTextContent('되돌릴 수 없어요');
    fireEvent.click(within(dialog).getByRole('button', { name: '삭제하기' }));
    expect(await screen.findByText('문서를 삭제했어요.')).toBeVisible();
    expect(await client.getUsage()).toMatchObject({ value: { documentCount: 5 } });
  });

  it('waits for the fresh version before deleting right after a move', async () => {
    const real = createMockDocumentHub('normal');
    let release = () => {};
    let hold = false;
    const getDocument: DocumentHubClient['getDocument'] = async (id) => {
      if (hold) await new Promise<void>((resolve) => (release = resolve));
      return real.getDocument(id);
    };
    open({ ...real, getDocument });
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    hold = true;
    press('이동');
    fireEvent.click(screen.getByLabelText('여행'));
    press('옮기기');
    await screen.findByText('문서를 옮겼어요.');
    press('삭제');
    expect(screen.getByRole('button', { name: '삭제하기' })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: '삭제하기' })).toBeEnabled());
    press('삭제하기');
    expect(await screen.findByText('문서를 삭제했어요.')).toBeVisible();
  });

  it('creates, renames and deletes a category', async () => {
    start('normal');
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    type('새 카테고리', '여행');
    press('만들기');
    expect(await screen.findByRole('alert')).toHaveTextContent('같은 이름의 카테고리가 이미');
    type('새 카테고리', '레시피');
    press('만들기');
    fireEvent.click(await screen.findByRole('button', { name: '레시피 이름 바꾸기' }));
    type('새 이름', '요리');
    press('바꾸기');
    fireEvent.click(await screen.findByRole('button', { name: '요리 삭제' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('되돌릴 수 없어요');
    press('삭제하기');
    await waitFor(() => expect(screen.queryByRole('button', { name: /요리/ })).toBeNull());
  });

  it('explains why a category with documents cannot be deleted', async () => {
    start('normal');
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    press('업무 삭제');
    expect(screen.getByRole('dialog', { name: '문서를 먼저 옮겨 주세요' })).toBeVisible();
    expect(screen.queryByRole('button', { name: '삭제하기' })).toBeNull();
    press('문서 보기');
    await waitFor(() => expect(screen.queryByText('제주 3박 4일 일정')).toBeNull());
  });

  it('warns before leaving unsaved text', async () => {
    open(createMockDocumentHub('normal'), '/documents/new');
    await screen.findByLabelText('제목');
    type('내용', '쓰던 글');
    press('취소');
    press('계속 쓰기');
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    press('취소');
    press('버리고 나가기');
    expect(await screen.findByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
  });

  it('asks before a link leaves unsaved text, and lets the choice stand', async () => {
    const real = createMockDocumentHub('normal');
    render(
      <MemoryRouter initialEntries={['/documents/new']}>
        <Link to="/guide?a=1">가이드</Link>
        <Routes>
          <Route path="/documents/*" element={<DocumentHubApp client={real} />} />
          <Route path="/guide" element={<p>가이드 화면</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByLabelText('제목');
    type('내용', '쓰던 글');
    await follow('가이드');
    press('계속 쓰기');
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    await follow('가이드');
    press('버리고 나가기');
    expect(await screen.findByText('가이드 화면')).toBeVisible();
  });

  it('lets a link through when nothing was written', async () => {
    render(
      <MemoryRouter initialEntries={['/documents/new']}>
        <Link to="/guide">가이드</Link>
        <Routes>
          <Route
            path="/documents/*"
            element={<DocumentHubApp client={createMockDocumentHub('normal')} />}
          />
          <Route path="/guide" element={<p>가이드 화면</p>} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByLabelText('제목');
    await follow('가이드');
    expect(await screen.findByText('가이드 화면')).toBeVisible();
  });

  it.each([
    ['offline', '불러오지 못했어요', '다시 불러오기'],
    ['signed-out', '로그인하면 볼 수 있어요', '로그인하기'],
    ['forbidden', '아직 쓸 수 없는 계정이에요', '처음 화면으로'],
  ] as const)('explains the %s state with one action', async (scenario, title, action) => {
    start(scenario);
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByText(action)).toBeVisible();
  });

  it('shows a loading state and an unknown document state', async () => {
    const { unmount } = start('loading');
    expect(screen.getByRole('status')).toHaveTextContent('불러오고 있어요');
    unmount();
    open(createMockDocumentHub('normal'), '/documents/none');
    expect(await screen.findByRole('heading', { name: '문서를 찾을 수 없어요' })).toBeVisible();
  });
});
