// RPL-547: 미리 만든 /login HTML을 이어받을 때 준비 전 입력이 유실되지 않는지 확인한다. 합성 값만 쓴다.
import { act, fireEvent, screen } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoginPage, type LoginInput } from '@/pages/beta/LoginPage';
import type { SubmitFn } from '@/components/beta/useGatedSubmit';

const ENTRY = `?clientId=client_1&interactionUid=uid-1&bindingHash=${'e'.repeat(64)}&scope=docs%3Aread`;
const TARGET = 'https://login.example.test/session';

let root: Root | null = null;
let container: HTMLElement | null = null;

function page(search: string, submit: SubmitFn<LoginInput>) {
  return (
    <MemoryRouter initialEntries={[`/login${search}`]}>
      <LoginPage submitTarget={TARGET} submit={submit} />
    </MemoryRouter>
  );
}

// 빌드 때는 쿼리를 모르므로 서버 쪽은 항상 쿼리 없는 /login으로 그린다.
function placePrerendered(submit: SubmitFn<LoginInput>) {
  container = document.createElement('div');
  container.innerHTML = renderToString(page('', submit));
  document.body.appendChild(container);
}

async function hydrate(search: string, submit: SubmitFn<LoginInput>) {
  const errors: unknown[] = [];
  await act(async () => {
    root = hydrateRoot(container!, page(search, submit), {
      onRecoverableError: (error) => errors.push(error),
    });
  });
  return errors;
}

describe('미리 만든 로그인 화면 이어받기', () => {
  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
  });

  it.each([
    ['진입값 없음', '', null],
    ['진입값 있음', ENTRY, '로그인하면 연결을 허용할지 물어봐요.'],
    ['잘못된 진입값', '?clientId=bad%20value', /연결 요청 정보가 올바르지 않아요/],
  ])(
    '%s: 준비 전에는 비활성, 준비 뒤에는 같은 칸이 활성이고 불일치가 없다',
    async (_l, search, note) => {
      const submit = vi.fn(async () => 'failed' as const);
      placePrerendered(submit);
      const id = screen.getByLabelText('아이디');
      expect(id).toBeDisabled();
      expect(screen.getByLabelText('비밀번호')).toBeDisabled();
      expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();

      expect(await hydrate(search, submit)).toEqual([]);
      expect(screen.getByLabelText('아이디')).toBe(id);
      expect(id).toBeEnabled();
      expect(screen.getByLabelText('비밀번호')).toBeEnabled();
      expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled();
      if (note !== null) expect(screen.getByText(note)).toBeInTheDocument();
    },
  );

  it('준비 뒤 자동 완성으로 채운 값이 그대로 제출된다', async () => {
    const submit = vi.fn(async () => 'failed' as const);
    placePrerendered(submit);
    await hydrate(ENTRY, submit);
    fireEvent.input(screen.getByLabelText('아이디'), { target: { value: 'synthetic01' } });
    fireEvent.input(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw-123' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '로그인' })));
    expect(submit).toHaveBeenCalledExactlyOnceWith(TARGET, {
      userId: 'synthetic01',
      password: 'synthetic-pw-123',
    });
  });
});
