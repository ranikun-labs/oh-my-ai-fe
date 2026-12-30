// 저장 안내를 확인하기 전에는 글이 서버로 가지 않는지 고정한다(RPL-633).
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockDocumentHub } from '@/lib/document-hub/mock';

import { storageNoticeKey } from '@/lib/document-hub/storage-notice';

import { DocumentHubApp } from './DocumentHubApp';

const TITLE = '저장하기 전에 확인해 주세요';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function open(path: string, client = createMockDocumentHub('normal')) {
  const create = vi.spyOn(client, 'createDocument');
  const update = vi.spyOn(client, 'updateDocument');
  const createCategory = vi.spyOn(client, 'createCategory');
  const renameCategory = vi.spyOn(client, 'renameCategory');
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/documents/*" element={<DocumentHubApp client={client} />} />
      </Routes>
    </MemoryRouter>,
  );
  return { create, update, createCategory, renameCategory };
}
async function write(title: string) {
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('내용'), { target: { value: '본문' } });
}

describe('저장 안내 확인', () => {
  it('새 글은 확인하기 전에 보내지 않고, 돌아가면 쓴 글이 남는다', async () => {
    const { create } = open('/documents/new');
    await write('새 글');
    press('저장하기');
    const dialog = screen.getByRole('dialog', { name: TITLE });
    expect(dialog.textContent).toContain('건강 정보처럼 민감한 정보');
    expect(dialog.textContent).toContain('다른 사람의 정보');
    expect(dialog.textContent).not.toMatch(/동의|[0-9]+일/);
    expect(create).not.toHaveBeenCalled();
    press('돌아가기');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByLabelText('내용')).toHaveValue('본문');
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
    expect(create).not.toHaveBeenCalled();
  });

  it('확인하면 한 번만 저장하고, 같은 화면에서는 다시 묻지 않는다', async () => {
    const { create, update } = open('/documents/new');
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await screen.findByRole('heading', { level: 1, name: '새 글' });
    expect(create).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link', { name: '수정' }));
    await write('고친 글');
    press('저장하기');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  });

  it('이미 있는 글을 고칠 때도 확인하기 전에는 보내지 않는다', async () => {
    const client = createMockDocumentHub('normal');
    const found = await client.listDocuments({});
    const id = found.ok ? found.value.items[0].id : '';
    const { update } = open(`/documents/${id}/edit`, client);
    await write('고친 글');
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
    expect(update).not.toHaveBeenCalled();
  });

  it.each(['만들기', '바꾸기'])('카테고리 %s도 확인하기 전에는 보내지 않는다', async (button) => {
    const { createCategory, renameCategory } = open('/documents');
    const sent = button === '만들기' ? createCategory : renameCategory;
    fireEvent.click(await screen.findByRole('button', { name: '카테고리 관리' }));
    if (button === '바꾸기')
      fireEvent.click(screen.getAllByRole('button', { name: /이름 바꾸기$/ })[0]);
    const name = () => screen.getByLabelText(button === '만들기' ? '새 카테고리' : '새 이름');
    fireEvent.change(name(), { target: { value: '새 이름표' } });
    press(button);
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
    press('돌아가기');
    expect(name()).toHaveValue('새 이름표');
    expect(createCategory).not.toHaveBeenCalled();
    expect(renameCategory).not.toHaveBeenCalled();

    press(button);
    press('확인하고 저장하기');
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    // 확인은 글 저장과 함께 쓴다. 이어서 만들 때는 다시 묻지 않는다.
    await waitFor(() => expect(screen.getByLabelText('새 카테고리')).toHaveValue(''));
    fireEvent.change(screen.getByLabelText('새 카테고리'), { target: { value: '둘째' } });
    await waitFor(() => expect(screen.getByRole('button', { name: '만들기' })).toBeEnabled());
    press('만들기');
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    await waitFor(() => expect(createCategory).toHaveBeenCalledTimes(button === '만들기' ? 2 : 1));
  });
});

// 저장 안내 확인 표시는 계정 번호의 해시 키로 브라우저 저장소에 남는다(RPL-633).
const SUB = 'synthetic-account-sub-0001';
const OTHER_SUB = 'synthetic-account-sub-0002';
const keyOf = (sub: string) => () => storageNoticeKey(sub);

function mount(
  path: string,
  noticeKey: () => string | null,
  client = createMockDocumentHub('normal'),
) {
  const create = vi.spyOn(client, 'createDocument');
  const view = render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/documents/*"
          element={<DocumentHubApp client={client} noticeKey={noticeKey} />}
        />
      </Routes>
    </MemoryRouter>,
  );
  return { create, unmount: view.unmount };
}

describe('저장 안내는 계정·브라우저마다 한 번만 확인한다', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('확인한 뒤 새로고침해도 다시 묻지 않는다', async () => {
    const first = mount('/documents/new', keyOf(SUB));
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await waitFor(() => expect(first.create).toHaveBeenCalledTimes(1));
    first.unmount();

    const again = mount('/documents/new', keyOf(SUB));
    await write('또 쓴 글');
    press('저장하기');
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    await waitFor(() => expect(again.create).toHaveBeenCalledTimes(1));
  });

  it('다른 계정으로 바뀌면 그 계정 기준으로 다시 묻는다', async () => {
    const first = mount('/documents/new', keyOf(SUB));
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await waitFor(() => expect(first.create).toHaveBeenCalledTimes(1));
    first.unmount();

    mount('/documents/new', keyOf(OTHER_SUB));
    await write('다른 계정 글');
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
  });

  it('돌아가기는 표시를 남기지 않아서 다음에도 묻는다', async () => {
    mount('/documents/new', keyOf(SUB));
    await write('새 글');
    press('저장하기');
    press('돌아가기');
    expect(window.localStorage.length).toBe(0);
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
  });

  it('저장소가 막히면 저장은 되고, 다음 화면에서는 다시 묻는다', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const first = mount('/documents/new', keyOf(SUB));
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await waitFor(() => expect(first.create).toHaveBeenCalledTimes(1));
    first.unmount();

    mount('/documents/new', keyOf(SUB));
    await write('다시 쓴 글');
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
  });

  it('계정을 모르면 저장소에 남기지 않고, 이 화면에서만 기억한다', async () => {
    const first = mount('/documents/new', () => null);
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await waitFor(() => expect(first.create).toHaveBeenCalledTimes(1));
    expect(window.localStorage.length).toBe(0);
    first.unmount();

    mount('/documents/new', () => null);
    await write('또 쓴 글');
    press('저장하기');
    expect(screen.getByRole('dialog', { name: TITLE })).toBeVisible();
  });

  it('저장소에는 계정 번호의 원문이 없고, 값은 1뿐이다', async () => {
    const first = mount('/documents/new', keyOf(SUB));
    await write('새 글');
    press('저장하기');
    press('확인하고 저장하기');
    await waitFor(() => expect(first.create).toHaveBeenCalledTimes(1));
    const saved = JSON.stringify(window.localStorage);
    expect(saved).not.toContain(SUB);
    expect(window.localStorage.getItem(storageNoticeKey(SUB))).toBe('1');
    expect(window.localStorage.key(0)).toMatch(/^devai\.hub\.storage-notice\.v1\.[0-9a-f]{64}$/);
  });
});
