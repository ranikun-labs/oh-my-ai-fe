// 저장 안내를 확인하기 전에는 글이 서버로 가지 않는지 고정한다(RPL-633).
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createMockDocumentHub } from '@/lib/document-hub/mock';

import { DocumentHubApp } from './DocumentHubApp';

const TITLE = '저장하기 전에 확인해 주세요';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

function open(path: string, client = createMockDocumentHub('normal')) {
  const create = vi.spyOn(client, 'createDocument');
  const update = vi.spyOn(client, 'updateDocument');
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/documents/*" element={<DocumentHubApp client={client} />} />
      </Routes>
    </MemoryRouter>,
  );
  return { create, update };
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
});
