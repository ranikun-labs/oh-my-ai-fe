// 저장 성공 알림(Toast)은 서버가 성공을 돌려준 뒤에만 뜨고, 주소 기록에 남지 않는다(RPL-633).
import { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createMockDocumentHub } from '@/lib/document-hub/mock';

import { DocumentHubApp } from './DocumentHubApp';

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
async function write(title: string) {
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('내용'), { target: { value: '본문' } });
}
// 주소 기록(state)을 시험이 볼 수 있게 옮겨 준다.
function Probe({ onState }: { onState: (state: unknown) => void }) {
  const { state } = useLocation();
  useEffect(() => onState(state), [state, onState]);
  return null;
}

function mount(
  path: string,
  client = createMockDocumentHub('normal'),
  seen = true,
  onState: (state: unknown) => void = () => {},
) {
  const create = vi.spyOn(client, 'createDocument');
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/documents/*"
          element={
            <>
              <DocumentHubApp client={client} noticeSeen={seen} />
              <Probe onState={onState} />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { create };
}

// 알림 상자(role=status)의 글자. 상자는 처음부터 있고 글자만 바뀐다.
const toastBox = () => document.querySelector<HTMLElement>('.dh-toast');
const toastText = () => toastBox()?.textContent ?? '';

describe('저장 성공 알림', () => {
  it('저장하면 알림이 뜨고, 같은 글자 알림은 한 개만 있다', async () => {
    mount('/documents/new');
    await write('새 글');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '새 글' });
    expect(toastBox()).toHaveAttribute('role', 'status');
    expect(toastText()).toBe('저장했어요.');
    expect(document.querySelectorAll('.dh-toast')).toHaveLength(1);
    expect(document.querySelectorAll('.dh-toast-text')).toHaveLength(1);
  });

  it('알림은 한 번 띄운 뒤 주소 기록에서 비워서 새로고침하면 다시 나오지 않는다', async () => {
    let last: unknown = undefined;
    mount('/documents/new', createMockDocumentHub('normal'), true, (state) => {
      last = state;
    });
    await write('새 글');
    press('저장하기');
    await waitFor(() => expect(toastText()).toBe('저장했어요.'));
    await waitFor(() => expect(last).toBeNull());
  });

  it('오류가 나면 알림은 뜨지 않고, 오류 안내는 쓴 글 옆에 남는다', async () => {
    const client = createMockDocumentHub('normal');
    const { create } = mount('/documents/new', client);
    create.mockResolvedValueOnce({ ok: false, error: 'TEMPORARILY_UNAVAILABLE' });
    await write('새 글');
    press('저장하기');
    // 응답을 못 받은 실패는 '저장됐는지 확인하지 못했어요'로 알린다. 오류 안내는 경고 상자로 남는다.
    expect(await screen.findByRole('alert')).toHaveTextContent('쓴 글은 이 화면에 그대로 있어요');
    expect(toastText()).toBe('');
    expect(screen.getByLabelText('내용')).toHaveValue('본문');
  });

  it('오류가 생기면 떠 있던 알림을 바로 내린다', async () => {
    const client = createMockDocumentHub('normal');
    mount('/documents/new', client);
    await write('첫 글');
    press('저장하기');
    await screen.findByRole('heading', { level: 1, name: '첫 글' });
    expect(toastText()).toBe('저장했어요.');
    // 같은 글을 고쳐 저장할 때 실패하면 떠 있던 알림을 내린다.
    const update = vi.spyOn(client, 'updateDocument').mockResolvedValueOnce({
      ok: false,
      error: 'TEMPORARILY_UNAVAILABLE',
    });
    fireEvent.click(screen.getByRole('link', { name: '수정' }));
    fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '고친 글' } });
    press('저장하기');
    // 응답을 못 받은 실패는 '저장됐는지 확인하지 못했어요'로 알린다. 오류 안내는 경고 상자로 남는다.
    expect(await screen.findByRole('alert')).toHaveTextContent('쓴 글은 이 화면에 그대로 있어요');
    expect(update).toHaveBeenCalledTimes(1);
    expect(toastText()).toBe('');
  });
});

describe('저장 알림의 시간', () => {
  afterEach(() => vi.useRealTimers());

  it('4초 뒤 투명해지고, 120ms 뒤 글자가 비워진다', async () => {
    mount('/documents/new');
    await write('시계 글');
    // 설정이 끝난 뒤부터 가짜 시계를 쓴다. 저장 응답 지연(200ms)도 이 시계로 넘긴다.
    vi.useFakeTimers();
    const advance = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    press('저장하기');
    await advance(500);
    const box = () => document.querySelector('.dh-toast-text');
    expect(toastText()).toBe('저장했어요.');
    expect(box()?.getAttribute('data-shown')).toBe('true');
    await advance(3999);
    expect(box()?.getAttribute('data-shown')).toBe('true');
    expect(toastText()).toBe('저장했어요.');
    await advance(1);
    expect(box()?.getAttribute('data-shown')).toBe('false');
    // 내려가는 동안에는 글자가 남고, 120ms 뒤에 비워진다.
    expect(toastText()).toBe('저장했어요.');
    await advance(120);
    expect(toastText()).toBe('');
  });
});
