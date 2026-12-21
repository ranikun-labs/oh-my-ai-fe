// RPL-519: 로그인 실패 뒤 이메일 인증 화면으로 가는 안내 링크. 모든 값은 합성 데이터다.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { SubmitFn } from '@/components/beta/useGatedSubmit';
import { LoginPage, type LoginInput } from '@/pages/beta/LoginPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function fillAndSubmit(submit: SubmitFn<LoginInput>) {
  render(
    <MemoryRouter>
      <LoginPage submitTarget="synthetic-target" submit={submit} />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic01' } });
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'synthetic-pw-123' } });
  fireEvent.click(screen.getByRole('button', { name: '로그인' }));
}

describe('로그인 실패 뒤 이메일 인증 안내', () => {
  it('로그인이 실패하면 이메일 인증 화면 링크가 보인다', async () => {
    const submit = vi.fn<SubmitFn<LoginInput>>().mockResolvedValue('failed');
    fillAndSubmit(submit);
    const link = await waitFor(() =>
      screen.getByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' }),
    );
    expect(link.getAttribute('href')).toBe('/beta/verify-email');
  });

  it('로그인 전(실패 전)에는 링크가 보이지 않는다', () => {
    const submit = vi.fn<SubmitFn<LoginInput>>().mockResolvedValue('failed');
    render(
      <MemoryRouter>
        <LoginPage submitTarget="synthetic-target" submit={submit} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '이메일 인증을 아직 마치지 않았나요?' })).toBeNull();
  });
});
