import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { createMockDocumentHub, type MockScenario } from '@/lib/document-hub/mock';
import type { Category, DocumentHubClient } from '@/lib/document-hub/types';

import type { HubContext } from './hub-context';
import { DocumentEditPage } from './DocumentEditPage';

import { dayGroup, excerptOf, usageText } from './copy';
import { DocumentHubApp } from './DocumentHubApp';
import { parser } from './markdown-parser';

// 현재 주소를 기록해 찾기 말이 주소에 남는지 본다.
function Where({ onLocation }: { onLocation: (value: string) => void }) {
  const location = useLocation();
  useEffect(() => {
    onLocation(`${location.pathname}${location.search}`);
  }, [location, onLocation]);
  return null;
}
function openTracked(client: DocumentHubClient, path = '/documents') {
  const seen = { current: '' };
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where onLocation={(value) => (seen.current = value)} />
      <Routes>
        <Route path="/documents/*" element={<DocumentHubApp client={client} noticeSeen />} />
      </Routes>
    </MemoryRouter>,
  );
  return seen;
}

function open(client: DocumentHubClient, path = '/documents') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/documents/*" element={<DocumentHubApp client={client} noticeSeen />} />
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
const pick = (name: RegExp) =>
  fireEvent.change(screen.getByLabelText('카테고리 고르기'), {
    target: { value: screen.getByRole<HTMLOptionElement>('option', { name }).value },
  });
const manage = (name: string) => {
  press('관리');
  press(name);
};
const follow = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('link', { name }));

// 편집 화면만 붙여, 목록(카테고리)이 쓰는 도중 바뀌는 상황을 흉내 낸다.
function HubHarness({ client, categories }: { client: DocumentHubClient; categories: Category[] }) {
  const context: HubContext = {
    client,
    categories,
    empty: false,
    endFirst: undefined,
    holdFirst: () => {},
    denied: null,
    resume: undefined,
    previewId: undefined,
    closeKept: undefined,
    search: '',
    refresh: () => {},
    isNoticeSeen: () => true,
    confirmNotice: () => {},
    notify: () => {},
    hush: () => {},
    arrived: false,
  };
  return <Outlet context={context} />;
}

describe('document hub screens', () => {
  it('shows usage as a percentage only', async () => {
    const { container } = start('normal');
    expect(await screen.findByText('42% 사용 중')).toBeVisible();
    await screen.findByText('1월 고객 설문 정리');
    expect(container.textContent).not.toMatch(/\d\s*(바이트|[KMG]i?B)/i);
    const counts = { documentCount: 1, categoryCount: 1 };
    expect(usageText({ usedPercent: 0, state: 'normal', ...counts })).toBe('1% 미만 사용 중');
  });

  it('keeps the search text out of the address', async () => {
    const where = openTracked(createMockDocumentHub('normal'), '/documents');
    await screen.findByText('1월 고객 설문 정리');
    type('제목으로 찾기', '회의');
    await waitFor(() => expect(screen.queryByText('1월 고객 설문 정리')).toBeNull());
    expect(where.current).not.toContain('q=');
    expect(where.current).not.toContain('회의');
  });

  it('ignores an old ?q= address and removes it from the address', async () => {
    const where = openTracked(createMockDocumentHub('normal'), '/documents?q=회의');
    expect(await screen.findByText('1월 고객 설문 정리')).toBeVisible();
    await waitFor(() => expect(where.current).not.toContain('q='));
    expect(screen.getByLabelText('제목으로 찾기')).toHaveValue('');
  });

  it('keeps the search after opening a document, going back, and changing category', async () => {
    openTracked(createMockDocumentHub('normal'), '/documents');
    await screen.findByText('1월 고객 설문 정리');
    type('제목으로 찾기', '회의');
    await waitFor(() => expect(screen.queryByText('1월 고객 설문 정리')).toBeNull());
    fireEvent.click((await screen.findAllByRole('link', { name: /주간 회의 메모/ }))[0]);
    fireEvent.click((await screen.findAllByRole('link', { name: '← 문서 목록' }))[0]);
    expect(await screen.findByText('주간 회의 메모')).toBeVisible();
    expect(screen.queryByText('1월 고객 설문 정리')).toBeNull();
    expect(screen.getByLabelText('제목으로 찾기')).toHaveValue('회의');
    pick(/^여행/);
    expect(await screen.findByText('찾는 문서가 없어요')).toBeVisible();
  });

  it('searches titles and filters by category', async () => {
    start('normal');
    await screen.findByText('1월 고객 설문 정리');
    type('제목으로 찾기', '회의');
    await waitFor(() => expect(screen.queryByText('1월 고객 설문 정리')).toBeNull());
    expect(await screen.findByText('주간 회의 메모')).toBeVisible();
    pick(/^여행/);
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

  it('keeps the chosen category and every loaded page when coming back to the list', async () => {
    const real = createMockDocumentHub('normal');
    const listDocuments = vi.fn((query: Parameters<typeof real.listDocuments>[0]) =>
      real.listDocuments({ ...query, limit: 1 }),
    );
    open({ ...real, listDocuments });
    await screen.findByText('1월 고객 설문 정리');
    pick(/^업무/);
    await waitFor(() => expect(screen.queryByText('제주 3박 4일 일정')).toBeNull());
    await screen.findByRole('button', { name: '더 보기' });
    press('더 보기');
    // 새로 나온 첫 문서로 초점이 간다.
    await waitFor(() => expect(screen.getByRole('link', { name: /주간 회의 메모/ })).toHaveFocus());
    await follow(/주간 회의 메모/);
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '주간 회의 메모' })).toHaveFocus(),
    );
    const before = listDocuments.mock.calls.length;
    await follow('← 문서 목록');
    await waitFor(() => expect(screen.getByRole('link', { name: /주간 회의 메모/ })).toHaveFocus());
    // 돌아오면 새로 읽는다. 첫 쪽만이 아니라 펼쳤던 두 쪽을 모두 읽는다.
    await waitFor(() => expect(listDocuments.mock.calls.length).toBe(before + 2));
    expect(screen.getByRole('link', { name: /주간 회의 메모/ })).toBeVisible();
    expect(screen.getByRole('option', { name: /^업무/ })).toHaveProperty('selected', true);
  });

  it('groups documents by day and trims Markdown from the first lines', () => {
    const now = new Date(2026, 11, 24, 9);
    expect(dayGroup(new Date(2026, 11, 24, 0).toISOString(), now)).toBe('오늘');
    expect(dayGroup(new Date(2026, 11, 23, 23).toISOString(), now)).toBe('지난 7일');
    expect(dayGroup(new Date(2026, 11, 17, 0).toISOString(), now)).toBe('지난 7일');
    expect(dayGroup(new Date(2026, 11, 16, 23).toISOString(), now)).toBe('그 전');
    expect(
      excerptOf(
        '# 제목\n\n**굵은** 글과 [링크](https://a.b)\n- [ ] 할 일\n![x](https://a.b/c.png)',
      ),
    ).toBe('굵은 글과 링크 할 일');
  });

  it('moves from the title to the text with Enter instead of saving', async () => {
    const client = createMockDocumentHub('normal');
    const createDocument = vi.spyOn(client, 'createDocument');
    open(client, '/documents/new');
    fireEvent.keyDown(await screen.findByLabelText('제목'), { key: 'Enter' });
    expect(screen.getByLabelText('내용')).toHaveFocus();
    expect(createDocument).not.toHaveBeenCalled();
  });

  it('keeps what was on screen when a refresh fails', async () => {
    const real = createMockDocumentHub('normal');
    const getUsage = vi.fn(real.getUsage);
    open({ ...real, getUsage });
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    getUsage.mockResolvedValue({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
    await follow('← 문서 목록');
    await waitFor(() => expect(getUsage).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('42% 사용 중')).toBeVisible();
  });

  it('saves without a category and says the text goes to 내 문서 in the select', async () => {
    const real = createMockDocumentHub('normal');
    const createDocument = vi.spyOn(real, 'createDocument');
    open(real, '/documents/new');
    const select = await screen.findByLabelText<HTMLSelectElement>('카테고리');
    expect(select.selectedOptions[0].text).toBe('고르지 않음 (내 문서에 저장)');
    type('제목', '첫 글');
    type('내용', '안녕');
    press('저장하기');
    expect(await screen.findByRole('heading', { level: 1, name: '첫 글' })).toBeVisible();
    // 저장 성공은 알림(Toast, role=status 상자)으로 알린다(RPL-633).
    expect(screen.getByRole('status')).toHaveTextContent('저장했어요.');
    // 고르지 않은 글은 categoryId 항목 없이 보낸다.
    expect(createDocument.mock.calls[0][0]).not.toHaveProperty('categoryId');
    expect(await real.listCategories()).toMatchObject({
      value: {
        items: expect.arrayContaining([
          expect.objectContaining({ name: '내 문서', documentCount: 1 }),
        ]),
      },
    });
  });

  it('shows an existing 내 문서 once and keeps it chosen as the default', async () => {
    const real = createMockDocumentHub('normal');
    await real.createCategory('내 문서', 'box');
    const createDocument = vi.spyOn(real, 'createDocument');
    open(real, '/documents/new');
    const select = await screen.findByLabelText<HTMLSelectElement>('카테고리');
    const boxes = [...select.options].filter((option) => option.text.startsWith('내 문서'));
    expect(boxes).toHaveLength(1);
    expect(boxes[0].text).toBe('내 문서 (고르지 않으면 여기에 저장)');
    expect(boxes[0].selected).toBe(true);
    expect(select.options).toHaveLength(5);
    type('제목', '글');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '글' });
    expect(createDocument.mock.calls[0][0]).not.toHaveProperty('categoryId');
  });

  it('keeps the category I was viewing as chosen when I start writing', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    const viewing = listed.ok ? listed.value.items[0] : null;
    if (viewing === null) throw new Error('no categories');
    const createDocument = vi.spyOn(real, 'createDocument');
    open(real, `/documents/new?category=${viewing.id}`);
    const select = await screen.findByLabelText<HTMLSelectElement>('카테고리');
    expect(select.value).toBe(viewing.id);
    type('제목', '업무 글');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '업무 글' });
    expect(createDocument.mock.calls[0][0].categoryId).toBe(viewing.id);
  });

  it('shows the category limit when the default box cannot be made', async () => {
    const real = createMockDocumentHub('normal');
    open(
      { ...real, createDocument: async () => ({ ok: false, error: 'CATEGORY_LIMIT_REACHED' }) },
      '/documents/new',
    );
    await screen.findByLabelText('제목');
    type('제목', '글');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('카테고리를 더 만들 수 없어요.');
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
  });

  it('does not pick a category by itself while writing without one', async () => {
    const client = createMockDocumentHub('empty');
    const createDocument = vi.spyOn(client, 'createDocument');
    open(client, '/documents/new');
    await screen.findByLabelText('제목');
    // 아직 아무것도 없으면 사용량과 카테고리 단추를 보이지 않는다.
    expect(screen.queryByText(/저장 공간/)).toBeNull();
    expect(screen.queryByRole('button', { name: /카테고리/ })).toBeNull();
    expect(screen.getByText('고르지 않으면 ‘내 문서’에 저장돼요.')).toBeVisible();
    type('제목', '첫 글');
    press('저장하기');
    expect(await screen.findByRole('heading', { level: 1, name: '첫 글' })).toBeVisible();
    expect(createDocument.mock.calls[0][0]).not.toHaveProperty('categoryId');
    expect(await client.listCategories()).toMatchObject({
      value: { items: [{ name: '내 문서' }] },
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
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    expect(screen.getByLabelText('제목')).toHaveValue('다시');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '다시' });
    expect(createDocument.mock.calls[1][1]).toBe(createDocument.mock.calls[0][1]);
    // 결과를 모르고 다시 보낸 본문은 처음과 같다.
    expect(createDocument.mock.calls[1][0]).toEqual(createDocument.mock.calls[0][0]);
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
    // 결과를 모르는 채 실패했으므로 저장 결과가 정해질 때까지 카테고리를 잠가 둔다.
    expect(screen.getByLabelText('카테고리')).toBeDisabled();
  });

  // 저장 응답을 붙잡아 두고 그사이에 하는 일을 본다.
  function slowSave(saved = true) {
    const real = createMockDocumentHub('normal');
    let finish = () => {};
    const createDocument = vi.fn<DocumentHubClient['createDocument']>(async (draft, key) => {
      await new Promise<void>((resolve) => (finish = resolve));
      return saved
        ? real.createDocument(draft, key)
        : { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
    });
    return { client: { ...real, createDocument }, createDocument, finish: () => finish() };
  }

  it('asks when leaving during a save, and does not pull back someone who left', async () => {
    const { client, createDocument, finish } = slowSave();
    open(client, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '느린 글');
    press('저장하기');
    await waitFor(() => expect(createDocument).toHaveBeenCalledTimes(1));
    press('취소');
    expect(screen.getByRole('dialog', { name: '쓰던 글을 버리고 나갈까요?' })).toBeVisible();
    press('버리고 나가기');
    expect(await screen.findByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
    finish();
    // 저장은 끝까지 되므로 목록에는 보이지만, 화면은 옮기지 않는다.
    expect(await screen.findByRole('link', { name: /느린 글/ })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: '문서 허브' })).toBeVisible();
  });

  it.each([true, false])(
    'closes the question when the save ends while asking (saved: %s)',
    async (saved) => {
      const { client, createDocument, finish } = slowSave(saved);
      open(client, '/documents/new');
      await screen.findByLabelText('제목');
      type('제목', '느린 글');
      press('저장하기');
      await waitFor(() => expect(createDocument).toHaveBeenCalledTimes(1));
      press('취소');
      expect(screen.getByRole('dialog')).toBeVisible();
      finish();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      if (saved) {
        await screen.findByRole('heading', { level: 1, name: '느린 글' });
      } else {
        expect(screen.getByRole('alert')).toHaveTextContent('쓴 글은 이 화면에 그대로 있어요.');
        expect(screen.getByLabelText('제목')).toHaveValue('느린 글');
        expect(screen.getByLabelText('제목')).not.toHaveAttribute('readonly');
      }
    },
  );

  it('stays locked and saves once while the window width changes', async () => {
    let width = 1280;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return width >= Number(/([\d.]+)em/.exec(query)?.[1]) * 16;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    try {
      const { client, createDocument, finish } = slowSave();
      const { container } = open(client, '/documents/new');
      await screen.findByLabelText('제목');
      type('제목', '느린 글');
      press('저장하기');
      await waitFor(() => expect(createDocument).toHaveBeenCalledTimes(1));
      const columns = () => container.querySelector('.document-hub')?.getAttribute('data-columns');
      for (const [next, count] of [
        [1000, '2'],
        [390, '1'],
        [1280, '3'],
      ] as const) {
        act(() => {
          width = next;
          listeners.forEach((listener) => listener());
        });
        expect(columns()).toBe(count);
        expect(screen.getByLabelText('제목')).toHaveAttribute('readonly');
        expect(screen.getByLabelText('내용')).toHaveAttribute('readonly');
        const save = screen.getByRole('button', { name: '저장하고 있어요' });
        expect(save).toBeDisabled();
        fireEvent.submit(save.closest('form')!);
      }
      finish();
      await screen.findByRole('heading', { level: 1, name: '느린 글' });
      expect(createDocument).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('saves by category id after a rename, and asks again when the category is gone', async () => {
    const client = createMockDocumentHub('normal');
    const createDocument = vi.spyOn(client, 'createDocument');
    const listed = await client.listCategories();
    if (!listed.ok) throw new Error('no categories');
    const made = await client.createCategory('레시피', 'key-1');
    if (!made.ok) throw new Error('not created');
    open(client, `/documents/new?category=${made.value.id}`);
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    const renamed = await client.renameCategory(made.value.id, '요리', made.value.version);
    if (!renamed.ok) throw new Error('not renamed');
    await client.deleteCategory(made.value.id, renamed.value.version);
    press('저장하기');
    expect(
      await screen.findByText('고른 카테고리가 삭제됐어요. 다른 카테고리를 골라 주세요.'),
    ).toBeVisible();
    expect(createDocument.mock.calls[0][0].categoryId).toBe(made.value.id);
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    press('저장하기');
    expect(screen.getByLabelText('카테고리')).toHaveFocus();
    expect(createDocument).toHaveBeenCalledTimes(1);
    const other = listed.value.items[0];
    // 고른 뒤 이름이 바뀌어도 id로 저장한다.
    fireEvent.change(screen.getByLabelText('카테고리'), { target: { value: other.id } });
    await client.renameCategory(other.id, '새 이름', other.version);
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '국수' });
    expect(createDocument.mock.calls[1][0].categoryId).toBe(other.id);
  });

  it('lets me copy my text when the document was deleted elsewhere', async () => {
    const { client } = start('normal');
    await follow(/주간 회의 메모/);
    await follow('수정');
    await screen.findByLabelText('제목');
    type('내용', '고치던 글');
    const list = await client.listDocuments({ q: '주간 회의' });
    if (!list.ok) throw new Error('no documents');
    await client.deleteDocument(list.value.items[0].id, list.value.items[0].version);
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 삭제됐을 수 있어요');
    expect(screen.getByRole('button', { name: '내 글 복사하기' })).toBeEnabled();
    expect(screen.getByLabelText('내용')).toHaveValue('고치던 글');
  });

  it('keeps the first text when documents appear elsewhere, until I leave', async () => {
    const client = createMockDocumentHub('empty');
    const made = await client.createCategory('업무', 'k1');
    if (!made.ok) throw new Error('not created');
    open(client);
    await screen.findByLabelText('제목');
    type('내용', '첫 글이에요');
    await client.createDocument(
      { title: 'AI가 저장한 글', categoryId: made.value.id, content: '' },
      'k2',
    );
    press('카테고리 관리');
    type('새 카테고리', '공부');
    press('만들기');
    await screen.findByRole('button', { name: '공부 삭제' });
    press('닫기');
    expect(screen.getByLabelText('내용')).toHaveValue('첫 글이에요');
    // 이제 볼 목록이 있으므로 나갈 길이 생기고, 쓰던 글이 있으면 묻는다.
    press('문서 목록');
    press('계속 쓰기');
    expect(screen.getByLabelText('내용')).toHaveValue('첫 글이에요');
    press('문서 목록');
    press('버리고 나가기');
    expect(await screen.findByRole('link', { name: /AI가 저장한 글/ })).toBeVisible();
  });

  it('shows the list when the new count arrives after going back from the first save', async () => {
    const real = createMockDocumentHub('empty');
    const waiting: (() => void)[] = [];
    let slow = false;
    const getUsage: DocumentHubClient['getUsage'] = async () => {
      if (slow) await new Promise<void>((resolve) => waiting.push(resolve));
      return real.getUsage();
    };
    open({ ...real, getUsage });
    await screen.findByLabelText('제목');
    slow = true;
    type('제목', '첫 글');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '첫 글' });
    await follow('← 문서 목록');
    await waitFor(() => expect(waiting.length).toBeGreaterThan(1));
    slow = false;
    await act(async () => waiting.forEach((done) => done()));
    expect(await screen.findByRole('link', { name: /첫 글/ })).toBeVisible();
    expect(screen.queryByLabelText('제목')).toBeNull();
  });

  it.each(['/documents/new', '/documents'])('tells me what not to write at %s', async (path) => {
    open(createMockDocumentHub(path === '/documents' ? 'empty' : 'normal'), path);
    const text = await screen.findByLabelText('내용');
    const warning =
      '비밀번호나 주민등록번호, 건강 정보처럼 민감한 정보와 다른 사람의 정보는 적지 마세요.';
    expect(screen.getByText(warning)).toBeVisible();
    expect(text).toHaveAccessibleDescription(new RegExp(`^${warning} #이나`));
    press('미리보기');
    expect(screen.queryByText(warning)).toBeNull();
    expect(screen.queryByText(/#이나/)).toBeNull();
    press('쓰기');
    expect(screen.getByText(warning)).toBeVisible();
  });

  it('explains the write pause on every write and keeps my text, while reading still works', async () => {
    const paused = () => createMockDocumentHub('writes-paused');
    const notice = '지금은 저장을 잠시 멈췄어요. 읽기와 내려받기는 할 수 있어요.';
    // 읽기는 그대로다.
    const reading = open(paused());
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    reading.unmount();

    // 새 글.
    const create = open(paused(), '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '새 글');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent(notice);
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    expect(screen.getByRole('button', { name: '내 글 복사하기' })).toBeEnabled();
    create.unmount();

    // 고치기.
    const edit = open(paused());
    await follow(/주간 회의 메모/);
    await follow('수정');
    await screen.findByLabelText('내용');
    type('내용', '고치던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent(notice);
    expect(screen.getByLabelText('내용')).toHaveValue('고치던 글');
    edit.unmount();

    // 옮기기, 삭제, 카테고리 만들기.
    for (const act of ['이동', '삭제', 'category'] as const) {
      const view = open(paused());
      if (act === 'category') {
        await screen.findByRole('heading', { level: 1, name: '문서 허브' });
        press('카테고리 관리');
        type('새 카테고리', '공부');
        press('만들기');
      } else {
        await follow(/주간 회의 메모/);
        await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
        manage(act);
        if (act === '이동') fireEvent.click(screen.getByLabelText('여행'));
        press(act === '이동' ? '옮기기' : '삭제하기');
      }
      expect(await screen.findByText(notice)).toBeVisible();
      view.unmount();
    }
  });

  it.each(['삭제', '이동'])('does not move me when a late %s ends after I left', async (kind) => {
    const real = createMockDocumentHub('normal');
    let finish = () => {};
    const hold = () => new Promise<void>((resolve) => (finish = resolve));
    const client: DocumentHubClient = {
      ...real,
      deleteDocument: async (...args) => {
        await hold();
        return real.deleteDocument(...args);
      },
      updateDocument: async (...args) => {
        await hold();
        return real.updateDocument(...args);
      },
    };
    const listDocuments = vi.spyOn(client, 'listDocuments');
    open(client);
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    manage(kind);
    if (kind === '이동') fireEvent.click(screen.getByLabelText('여행'));
    press(kind === '이동' ? '옮기기' : '삭제하기');
    // 창이 열린 채로도 뒤로 가기나 주소로 다른 화면에 갈 수 있다. 시험에서는 링크로 대신한다.
    await follow('수정');
    await screen.findByLabelText('내용');
    type('내용', '쓰던 글');
    const before = listDocuments.mock.calls.length;
    await act(async () => finish());
    await waitFor(() => expect(listDocuments.mock.calls.length).toBeGreaterThan(before));
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
  });

  // 브라우저는 초점이 있던 단추가 잠기면 초점을 문서 처음으로 돌린다. jsdom은 그러지 않아 흉내 낸다.
  async function failWithFocus(button: HTMLElement, fail: () => void) {
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    // 잠긴 단추에는 blur()가 듣지 않는다. 초점을 다른 것에 옮겼다가 그것을 없앤다.
    const passing = document.body.appendChild(document.createElement('button'));
    passing.focus();
    passing.remove();
    expect(document.body).toHaveFocus();
    await act(async () => fail());
  }
  function failing<
    K extends 'createDocument' | 'updateDocument' | 'deleteDocument' | 'createCategory',
  >(name: K) {
    const real = createMockDocumentHub('normal');
    let fail = () => {};
    const held = () =>
      new Promise((resolve) => {
        fail = () => resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
      });
    return { client: { ...real, [name]: held } as DocumentHubClient, fail: () => fail() };
  }

  it('asks me to pick again when my category is gone and none is left, and lets me choose 내 문서 directly', async () => {
    const client = createMockDocumentHub('empty');
    const made = await client.createCategory('레시피', 'k');
    if (!made.ok) throw new Error('not created');
    const createDocument = vi.spyOn(client, 'createDocument');
    open(client, `/documents/new?category=${made.value.id}`);
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    await client.deleteCategory(made.value.id, made.value.version);
    press('저장하기');
    expect(
      await screen.findByText('고른 카테고리가 삭제됐어요. 다른 카테고리를 골라 주세요.'),
    ).toBeVisible();
    press('저장하기');
    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    fireEvent.change(screen.getByLabelText('카테고리'), { target: { value: '' } });
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '국수' });
    expect(createDocument.mock.calls[1][0]).not.toHaveProperty('categoryId');
  });

  it('explains the write pause when renaming or deleting a category', async () => {
    const notice = '지금은 저장을 잠시 멈췄어요. 읽기와 내려받기는 할 수 있어요.';
    const real = createMockDocumentHub('normal');
    await real.createCategory('빈 곳', 'e');
    // 쓰기 중단 응답을 흉내 낸다. 이름 바꾸기와 삭제만 막고, 읽기는 그대로 둔다.
    const refuse = async () => ({ ok: false as const, error: 'WRITES_PAUSED' as const });
    open({ ...real, renameCategory: refuse, deleteCategory: refuse });
    await screen.findByRole('button', { name: '카테고리 관리' });
    press('카테고리 관리');
    press('업무 이름 바꾸기');
    type('새 이름', '새 업무');
    press('바꾸기');
    expect(await screen.findByText(notice)).toBeVisible();
    press('취소');
    press('빈 곳 삭제');
    press('삭제하기');
    expect(await screen.findByText(notice)).toBeVisible();
  });

  it('keeps the unknown-save notice when a retry is refused for the write pause', async () => {
    const real = createMockDocumentHub('normal');
    const createDocument = vi
      .fn<DocumentHubClient['createDocument']>()
      .mockResolvedValueOnce({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' })
      .mockResolvedValueOnce({ ok: false, error: 'WRITES_PAUSED' });
    open({ ...real, createDocument }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '글');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    press('저장하기');
    await waitFor(() => expect(createDocument).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
  });

  it('검수 재현 MAJOR-1: 저장 결과를 모르는 동안에는 카테고리를 바꿀 수 없다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    const work = listed.ok ? listed.value.items[0] : null;
    if (work === null) throw new Error('no categories');
    // 첫 저장은 반영되고 답만 잃는다.
    let sent = 0;
    const createDocument: DocumentHubClient['createDocument'] = async (draft, key) => {
      const result = await real.createDocument(draft, key);
      return sent++ === 0 ? { ok: false, error: 'TEMPORARILY_UNAVAILABLE' } : result;
    };
    open({ ...real, createDocument }, `/documents/new?category=${work.id}`);
    await screen.findByLabelText('제목');
    type('제목', '글');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    expect(screen.getByLabelText('카테고리')).toBeDisabled();
    // 내 글 복사하기는 계속 보인다.
    expect(screen.getByRole('button', { name: '내 글 복사하기' })).toBeEnabled();
  });

  it('검수 재현 MINOR-1: 계정이 바뀌어 글만 남았으면 카테고리를 다시 고르라고 하지 않는다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listDocuments({});
    const id = listed.ok ? listed.value.items[0].id : '';
    render(
      <MemoryRouter initialEntries={[`/documents/${id}/edit`]}>
        <Routes>
          <Route
            path="/documents/*"
            element={<DocumentHubApp client={real} noticeSeen onCloseKept={() => {}} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('다른 계정으로 바뀌어 저장할 수 없어요.')).toBeVisible();
    expect(
      screen.queryByText('고른 카테고리가 삭제됐어요. 다른 카테고리를 골라 주세요.'),
    ).toBeNull();
  });

  it('카테고리 한도가 찬 저장 화면은 다른 카테고리를 고르라고 덧붙인다', async () => {
    const real = createMockDocumentHub('normal');
    open(
      { ...real, createDocument: async () => ({ ok: false, error: 'CATEGORY_LIMIT_REACHED' }) },
      '/documents/new',
    );
    await screen.findByLabelText('제목');
    type('제목', '글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카테고리를 더 만들 수 없어요. 안 쓰는 카테고리를 정리해 주세요. 다른 카테고리를 골라 저장해 주세요.',
    );
  });

  it('MINOR-4: 저장 결과를 모르는 중에 고른 카테고리가 지워지면 다른 카테고리를 고를 수 있다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    if (!listed.ok) throw new Error('no categories');
    const made = await real.createCategory('레시피', 'k');
    if (!made.ok) throw new Error('not created');
    // 첫 저장은 반영되지 않고 답만 없다. 결과를 모르는 상태가 된다.
    let first = true;
    const createDocument = vi.fn<DocumentHubClient['createDocument']>((draft, key) => {
      if (first) {
        first = false;
        return Promise.resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
      }
      return real.createDocument(draft, key);
    });
    const client: DocumentHubClient = { ...real, createDocument };
    const withCategories = (items: Category[]) => (
      <MemoryRouter initialEntries={[`/documents/new?category=${made.value.id}`]}>
        <Routes>
          <Route element={<HubHarness client={client} categories={items} />}>
            <Route path="/documents/new" element={<DocumentEditPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const { rerender } = render(withCategories([...listed.value.items, made.value]));
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    // 그사이 카테고리가 지워지고 목록이 새로 읽힌다. 쓰던 화면은 그대로다.
    await real.deleteCategory(made.value.id, made.value.version);
    rerender(withCategories(listed.value.items));
    expect(await screen.findByText(/고른 카테고리가 삭제됐어요/)).toHaveTextContent(
      '저장하면 이전 저장이 됐는지 Dev AI가 먼저 확인해요.',
    );
    const select = screen.getByLabelText<HTMLSelectElement>('카테고리');
    expect(select).toBeEnabled();
    fireEvent.change(select, { target: { value: listed.value.items[0].id } });
    press('저장하기');
    // 먼저 앞 요청을 같은 키와 같은 내용으로 다시 보내 확인하고(X는 지워져 거절), 그다음 고른 카테고리로 새로 만든다.
    await waitFor(() => expect(createDocument.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(createDocument.mock.calls[1][0].categoryId).toBe(made.value.id);
    expect(createDocument.mock.calls[2][0].categoryId).toBe(listed.value.items[0].id);
    const all = await real.listDocuments({});
    expect(all.ok && all.value.items.filter((d) => d.title === '국수')).toHaveLength(1);
  });

  // 결과를 모르는 채 카테고리가 지워진 뒤에는, 저장 전까지 고르기를 몇 번이든 바꿔도 잠기지 않는다.
  it('MINOR-5: 다시 고른 뒤에도 키보드 초점을 잃지 않고 또 바꿀 수 있다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    if (!listed.ok) throw new Error('no categories');
    const made = await real.createCategory('레시피', 'k');
    if (!made.ok) throw new Error('not created');
    let first = true;
    const createDocument = vi.fn<DocumentHubClient['createDocument']>((draft, key) => {
      if (first) {
        first = false;
        return Promise.resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
      }
      return real.createDocument(draft, key);
    });
    const client: DocumentHubClient = { ...real, createDocument };
    const withCategories = (items: Category[]) => (
      <MemoryRouter initialEntries={[`/documents/new?category=${made.value.id}`]}>
        <Routes>
          <Route element={<HubHarness client={client} categories={items} />}>
            <Route path="/documents/new" element={<DocumentEditPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const { rerender } = render(withCategories([...listed.value.items, made.value]));
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    await real.deleteCategory(made.value.id, made.value.version);
    rerender(withCategories(listed.value.items));
    await screen.findByText(/고른 카테고리가 삭제됐어요/);
    const select = screen.getByLabelText<HTMLSelectElement>('카테고리');
    select.focus();
    fireEvent.change(select, { target: { value: listed.value.items[0].id } });
    expect(select).toBeEnabled();
    expect(select).toHaveFocus();
    expect(select.value).toBe(listed.value.items[0].id);
    fireEvent.change(select, { target: { value: listed.value.items[1].id } });
    expect(select).toBeEnabled();
    expect(select).toHaveFocus();
    expect(select.value).toBe(listed.value.items[1].id);
    press('저장하기');
    await waitFor(() => expect(createDocument.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(createDocument.mock.calls[2][0].categoryId).toBe(listed.value.items[1].id);
    const all = await real.listDocuments({});
    expect(all.ok && all.value.items.filter((d) => d.title === '국수')).toHaveLength(1);
  });

  it('MINOR-6: 고른 카테고리가 지워졌을 때 고르지 않음으로 바꿨다가 다른 카테고리로 끝낼 수 있다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    if (!listed.ok) throw new Error('no categories');
    const made = await real.createCategory('레시피', 'k');
    if (!made.ok) throw new Error('not created');
    let first = true;
    const createDocument = vi.fn<DocumentHubClient['createDocument']>((draft, key) => {
      if (first) {
        first = false;
        return Promise.resolve({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
      }
      return real.createDocument(draft, key);
    });
    const client: DocumentHubClient = { ...real, createDocument };
    const withCategories = (items: Category[]) => (
      <MemoryRouter initialEntries={[`/documents/new?category=${made.value.id}`]}>
        <Routes>
          <Route element={<HubHarness client={client} categories={items} />}>
            <Route path="/documents/new" element={<DocumentEditPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const { rerender } = render(withCategories([...listed.value.items, made.value]));
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    await real.deleteCategory(made.value.id, made.value.version);
    rerender(withCategories(listed.value.items));
    await screen.findByText(/고른 카테고리가 삭제됐어요/);
    const select = screen.getByLabelText<HTMLSelectElement>('카테고리');
    // 목록에 '내 문서'가 없으니 '고르지 않음' 항목이 있다.
    fireEvent.change(select, { target: { value: '' } });
    expect(select).toBeEnabled();
    fireEvent.change(select, { target: { value: listed.value.items[0].id } });
    expect(select).toBeEnabled();
    press('저장하기');
    await waitFor(() => expect(createDocument.mock.calls.length).toBeGreaterThanOrEqual(3));
    // 앞 요청은 지워진 카테고리로 같은 키 재확인, 그다음 마지막으로 고른 카테고리로 한 번만 만든다.
    expect(createDocument.mock.calls[1][0].categoryId).toBe(made.value.id);
    expect(createDocument.mock.calls[2][0].categoryId).toBe(listed.value.items[0].id);
    const all = await real.listDocuments({});
    expect(all.ok && all.value.items.filter((d) => d.title === '국수')).toHaveLength(1);
  });

  // 먼저 보낸 저장이 서버에 저장된 뒤 카테고리가 옮겨지고 지워졌다. 그다음 '고르지 않음'으로 저장해도 다시 잠기지 않는다.
  it('MINOR-6b: 먼저 보낸 저장이 옮겨진 뒤 고르지 않음으로 저장해도 다시 잠기지 않고 두 번 생기지 않는다', async () => {
    const real = createMockDocumentHub('normal');
    const listed = await real.listCategories();
    if (!listed.ok) throw new Error('no categories');
    const made = await real.createCategory('레시피', 'k');
    if (!made.ok) throw new Error('not created');
    let first = true;
    const createDocument = vi.fn<DocumentHubClient['createDocument']>(async (draft, key) => {
      if (first) {
        first = false;
        // 반영은 되고 답만 잃는다.
        await real.createDocument(draft, key);
        return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
      }
      return real.createDocument(draft, key);
    });
    const client: DocumentHubClient = { ...real, createDocument };
    const withCategories = (items: Category[]) => (
      <MemoryRouter initialEntries={[`/documents/new?category=${made.value.id}`]}>
        <Routes>
          <Route element={<HubHarness client={client} categories={items} />}>
            <Route path="/documents/new" element={<DocumentEditPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const { rerender } = render(withCategories([...listed.value.items, made.value]));
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    // 서버에서 그 글을 다른 카테고리로 옮기고, 처음 카테고리는 비운 뒤 지운다.
    const before = await real.listDocuments({});
    const doc = before.ok ? before.value.items.find((d) => d.title === '국수') : undefined;
    if (!doc) throw new Error('not saved');
    const moved = await real.updateDocument(doc.id, {
      title: '국수',
      content: '쓰던 글',
      categoryId: listed.value.items[0].id,
      expectedVersion: doc.version,
    });
    expect(moved.ok).toBe(true);
    await real.deleteCategory(made.value.id, made.value.version);
    rerender(withCategories(listed.value.items));
    await screen.findByText(/고른 카테고리가 삭제됐어요/);
    const select = screen.getByLabelText<HTMLSelectElement>('카테고리');
    fireEvent.change(select, { target: { value: '' } });
    press('저장하기');
    await waitFor(() => expect(createDocument.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    expect(select).toBeEnabled();
    expect(screen.getByLabelText('제목')).toHaveValue('국수');
    expect(screen.getByLabelText('내용')).toHaveValue('쓰던 글');
    const all = await real.listDocuments({});
    expect(all.ok && all.value.items.filter((d) => d.title === '국수')).toHaveLength(1);
  });

  // 새 글에서 답을 잃은 저장 뒤 다른 곳에서 고쳐져 충돌이 난다. 그다음 '새 문서로 저장하기'는 새 글을 연다.
  it('충돌이 난 새 글에서 새 문서로 저장하면 새 글이 열리고 원래 글은 그대로다', async () => {
    const real = createMockDocumentHub('normal');
    let first = true;
    const createDocument = vi.fn<DocumentHubClient['createDocument']>(async (draft, key) => {
      if (first) {
        first = false;
        await real.createDocument(draft, key);
        return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
      }
      return real.createDocument(draft, key);
    });
    open({ ...real, createDocument }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '국수');
    type('내용', '쓰던 글');
    press('저장하기');
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
    const listed = await real.listDocuments({});
    const original = listed.ok ? listed.value.items.find((d) => d.title === '국수') : undefined;
    if (!original) throw new Error('not saved');
    // 다른 곳에서 그 글을 고친다. 이 화면의 다음 저장은 충돌한다.
    await real.updateDocument(original.id, {
      title: '국수',
      content: '다른 곳에서 고친 글',
      expectedVersion: original.version,
    });
    type('내용', '내가 고친 글');
    press('저장하기');
    await screen.findByRole('button', { name: '새 문서로 저장하기' });
    press('새 문서로 저장하기');
    expect(await screen.findByRole('heading', { level: 1, name: '국수' })).toBeVisible();
    // 읽기 화면에 새 글의 본문이 있고, 쓰던 칸은 더 없다.
    expect((await screen.findAllByText('내가 고친 글')).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('내용')).toBeNull();
    const all = await real.listDocuments({});
    const mine = (all.ok ? all.value.items : []).filter((item) => item.title === '국수');
    const read = await Promise.all(mine.map((item) => real.getDocument(item.id)));
    const contents = read.flatMap((r) => (r.ok ? [r.value.content] : []));
    expect(contents.sort()).toEqual(['내가 고친 글', '다른 곳에서 고친 글'].sort());
  });

  it.each([
    ['알 수 없는 실패', 'TEMPORARILY_UNAVAILABLE'],
    ['저장 공간 초과', 'STORAGE_QUOTA_EXCEEDED'],
    ['카테고리 한도 초과', 'CATEGORY_LIMIT_REACHED'],
    ['쓰기 중단', 'WRITES_PAUSED'],
    ['로그인 만료', 'UNAUTHENTICATED'],
  ] as const)('저장이 %s로 끝나도 제목과 본문이 남는다', async (_, error) => {
    const real = createMockDocumentHub('normal');
    open({ ...real, createDocument: async () => ({ ok: false, error }) }, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '남을 제목');
    type('내용', '남을 본문');
    press('저장하기');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByLabelText('제목')).toHaveValue('남을 제목');
    expect(screen.getByLabelText('내용')).toHaveValue('남을 본문');
  });

  it('저장이 시간 초과로 끝나도 제목과 본문이 남는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const real = createMockDocumentHub('normal');
      open({ ...real, createDocument: () => new Promise(() => {}) }, '/documents/new');
      await screen.findByLabelText('제목');
      type('제목', '시간 초과 글');
      type('내용', '시간 초과 본문');
      press('저장하기');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(25_000);
      });
      expect(await screen.findByRole('alert')).toBeVisible();
      expect(screen.getByLabelText('제목')).toHaveValue('시간 초과 글');
      expect(screen.getByLabelText('내용')).toHaveValue('시간 초과 본문');
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives the focus back to the save button when saving fails', async () => {
    const { client, fail } = failing('createDocument');
    open(client, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '글');
    const save = screen.getByRole('button', { name: '저장하기' });
    await failWithFocus(save, fail);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(save).toHaveFocus();
  });

  it('moves the focus to the message when the pressed button is gone', async () => {
    const real = createMockDocumentHub('conflict');
    let fail = () => {};
    open({
      ...real,
      createDocument: () =>
        new Promise((resolve) => {
          fail = () => resolve({ ok: false, error: 'STORAGE_QUOTA_EXCEEDED' });
        }),
    });
    await follow(/주간 회의 메모/);
    await follow('수정');
    await screen.findByLabelText('내용');
    type('내용', '내 글');
    press('저장하기');
    const asNew = await screen.findByRole('button', { name: '새 문서로 저장하기' });
    asNew.focus();
    fireEvent.click(asNew);
    await waitFor(() => expect(asNew).not.toBeInTheDocument());
    await act(async () => fail());
    expect(screen.getByRole('alert')).toHaveFocus();
  });

  it('leaves the focus alone when I moved on while saving', async () => {
    const { client, fail } = failing('createDocument');
    open(client, '/documents/new');
    await screen.findByLabelText('제목');
    type('제목', '글');
    const save = screen.getByRole('button', { name: '저장하기' });
    save.focus();
    fireEvent.click(save);
    const text = screen.getByLabelText('내용');
    text.focus();
    await act(async () => fail());
    expect(text).toHaveFocus();
  });

  it.each(['삭제', '이동'])('keeps the focus in the dialog when %s fails', async (kind) => {
    const { client, fail } = failing(kind === '이동' ? 'updateDocument' : 'deleteDocument');
    open(client);
    await follow(/주간 회의 메모/);
    await screen.findByRole('heading', { level: 1, name: '주간 회의 메모' });
    manage(kind);
    if (kind === '이동') fireEvent.click(screen.getByLabelText('여행'));
    const confirm = screen.getByRole('button', { name: kind === '이동' ? '옮기기' : '삭제하기' });
    await failWithFocus(confirm, fail);
    expect(confirm).toHaveFocus();
  });

  it('keeps the focus when making a category fails', async () => {
    const { client, fail } = failing('createCategory');
    open(client);
    await screen.findByText('주간 회의 메모');
    press('카테고리 관리');
    type('새 카테고리', '회의');
    const make = screen.getByRole('button', { name: '만들기' });
    await failWithFocus(make, fail);
    expect(make).toHaveFocus();
  });

  it('does not take focus from the text when more documents arrive late', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const real = createMockDocumentHub('normal');
      let finish = () => {};
      const listDocuments: DocumentHubClient['listDocuments'] = async (query) => {
        if (query.cursor) await new Promise<void>((resolve) => (finish = resolve));
        return real.listDocuments({ ...query, limit: 4 });
      };
      open({ ...real, listDocuments });
      await screen.findByRole('button', { name: '더 보기' });
      press('더 보기');
      await follow('새 문서');
      const text = await screen.findByLabelText('내용');
      text.focus();
      await act(async () => finish());
      expect(await screen.findByRole('link', { name: /이사 전에/ })).toBeVisible();
      expect(text).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ['UNAUTHENTICATED', '로그인하면 볼 수 있어요'],
    ['DEV_AI_NOT_GRANTED', '아직 쓸 수 없는 계정이에요'],
    ['DOCUMENT_HUB_CLOSED', '문서 허브를 잠시 닫았어요'],
  ] as const)('replaces the list on %s, but keeps the text being written', async (error, title) => {
    const real = createMockDocumentHub('normal');
    const getUsage = vi.fn(real.getUsage);
    const createDocument = vi.fn(real.createDocument).mockResolvedValue({
      ok: false,
      error: 'CATEGORY_NOT_FOUND',
    });
    open({ ...real, getUsage, createDocument });
    await follow('새 문서');
    await screen.findByLabelText('제목');
    type('제목', '쓰던 제목');
    getUsage.mockResolvedValue({ ok: false, error });
    press('저장하기');
    await waitFor(() => expect(getUsage).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: '내 글 복사하기' })).toBeVisible();
    expect(screen.getByLabelText('제목')).toHaveValue('쓰던 제목');
    // 그 뒤에 연결이 끊겨도 예전 목록을 되살리지 않는다.
    getUsage.mockResolvedValue({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
    press('취소');
    press('버리고 나가기');
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.queryByText('1월 고객 설문 정리')).toBeNull();
    await waitFor(() => expect(getUsage).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.queryByText('1월 고객 설문 정리')).toBeNull();
  });

  it('previews the text and keeps what was written', async () => {
    open(createMockDocumentHub('normal'), '/documents/new');
    const text = await screen.findByLabelText('내용');
    press('미리보기');
    expect(screen.getByRole('region', { name: '미리보기' })).toHaveTextContent(
      '아직 내용이 없어요',
    );
    press('쓰기');
    type('내용', '## 큰 제목\n\n- [ ] 할 일');
    press('미리보기');
    expect(await screen.findByRole('heading', { level: 3, name: '큰 제목' })).toBeVisible();
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(text).not.toBeVisible();
    press('쓰기');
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
    expect(await screen.findByRole('alert')).toHaveTextContent('저장됐는지 확인하지 못했어요');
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
    manage('삭제');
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
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /^저장하지 못했어요\. 쓴 글은 이 화면에 그대로 있어요\.저장 공간이 부족해요/,
    );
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
    manage('이동');
    fireEvent.click(screen.getByLabelText('여행'));
    press('옮기기');
    expect(await screen.findByText('문서를 옮겼어요.')).toBeVisible();
    expect(await screen.findByText(/^여행 · 오늘 수정/)).toBeVisible();
    manage('삭제');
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
    manage('이동');
    fireEvent.click(screen.getByLabelText('여행'));
    press('옮기기');
    await screen.findByText('문서를 옮겼어요.');
    manage('삭제');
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

  it('moves focus to the message when a category changed elsewhere first', async () => {
    const client = createMockDocumentHub('normal');
    vi.spyOn(client, 'renameCategory').mockResolvedValue({ ok: false, error: 'VERSION_CONFLICT' });
    open(client);
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    fireEvent.click(await screen.findByRole('button', { name: '업무 이름 바꾸기' }));
    press('바꾸기');
    const message = await screen.findByRole('alert');
    await waitFor(() => expect(message).toHaveFocus());
  });

  it('keeps focus the user moved while the list reloads after a category conflict', async () => {
    const real = createMockDocumentHub('normal');
    let release = () => {};
    let hold = false;
    const listCategories: DocumentHubClient['listCategories'] = async () => {
      if (hold) await new Promise<void>((resolve) => (release = resolve));
      return real.listCategories();
    };
    vi.spyOn(real, 'renameCategory').mockResolvedValue({ ok: false, error: 'VERSION_CONFLICT' });
    open({ ...real, listCategories });
    await screen.findByText('1월 고객 설문 정리');
    press('카테고리 관리');
    fireEvent.click(await screen.findByRole('button', { name: '업무 이름 바꾸기' }));
    hold = true;
    press('바꾸기');
    // 다시 읽기를 기다리지 않고 바로 안내 문장으로 간다.
    expect(await screen.findByRole('alert')).toHaveFocus();
    const name = screen.getByLabelText('새 카테고리');
    name.focus();
    type('새 카테고리', '레시피');
    expect(screen.getByRole('button', { name: '만들기' })).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: '만들기' })).toBeEnabled());
    expect(name).toHaveFocus();
  });

  it('keeps unsaved text when the preview fails', async () => {
    const client = createMockDocumentHub('normal');
    open(client, '/documents/new');
    await screen.findByLabelText('내용');
    type('내용', '# 아직 저장하지 않은 글');
    const parse = vi.spyOn(parser, 'parse').mockImplementation(() => {
      throw new TypeError('broken');
    });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    press('미리보기');
    await waitFor(() =>
      expect(screen.getByRole('region', { name: '미리보기' })).toHaveTextContent(
        '원문 그대로 보여 줘요.# 아직 저장하지 않은 글',
      ),
    );
    press('쓰기');
    expect(screen.getByLabelText('내용')).toHaveValue('# 아직 저장하지 않은 글');
    parse.mockRestore();
    log.mockRestore();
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
    expect(screen.getByRole('button', { name: '계속 쓰기' })).toHaveFocus();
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
          <Route path="/documents/*" element={<DocumentHubApp client={real} noticeSeen />} />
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
            element={<DocumentHubApp client={createMockDocumentHub('normal')} noticeSeen />}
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

// 삭제가 끝나면 목록과 사용량을 한 번만 새로 읽고, 지운 문서는 목록에 남지 않는다(RPL-633).
describe('document hub delete reads (RPL-633)', () => {
  it('reads the lists once after a delete, and the deleted document is gone', async () => {
    const base = createMockDocumentHub('normal');
    const counts = { categories: 0, usage: 0, documents: 0 };
    const client: DocumentHubClient = {
      ...base,
      listCategories: () => {
        counts.categories += 1;
        return base.listCategories();
      },
      getUsage: () => {
        counts.usage += 1;
        return base.getUsage();
      },
      listDocuments: (query) => {
        counts.documents += 1;
        return base.listDocuments(query);
      },
    };
    open(client);
    fireEvent.click(await screen.findByText('1월 고객 설문 정리'));
    await screen.findByRole('heading', { level: 1, name: '1월 고객 설문 정리' });
    manage('삭제');
    counts.categories = 0;
    counts.usage = 0;
    counts.documents = 0;
    press('삭제하기');
    expect(await screen.findByText('문서를 삭제했어요.')).toBeVisible();
    await waitFor(() => expect(screen.queryByText('1월 고객 설문 정리')).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(counts).toEqual({ categories: 1, usage: 1, documents: 1 });
  });
});

// 넓은 화면의 첫 화면은 목록 옆에 첫 글을 미리 보여 준다. 이 글을 지워도 주소가 바뀌지 않으므로 직접 새로 읽는다(RPL-633).
describe('document hub delete reads on a wide screen (RPL-633)', () => {
  it('reads the lists once and clears the deleted preview', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      const base = createMockDocumentHub('normal');
      const counts = { categories: 0, usage: 0, documents: 0 };
      const client: DocumentHubClient = {
        ...base,
        listCategories: () => {
          counts.categories += 1;
          return base.listCategories();
        },
        getUsage: () => {
          counts.usage += 1;
          return base.getUsage();
        },
        listDocuments: (query) => {
          counts.documents += 1;
          return base.listDocuments(query);
        },
      };
      open(client, '/documents');
      // 미리 보기 제목(dh-doc-title). 목록의 제목 줄과 구분한다.
      await waitFor(() => expect(document.getElementById('dh-doc-title')).not.toBeNull());
      const title = document.getElementById('dh-doc-title')?.textContent ?? '';
      expect(title).not.toBe('');
      manage('삭제');
      counts.categories = 0;
      counts.usage = 0;
      counts.documents = 0;
      press('삭제하기');
      expect(await screen.findByText('문서를 삭제했어요.')).toBeVisible();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(screen.queryByText(title)).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(counts).toEqual({ categories: 1, usage: 1, documents: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
