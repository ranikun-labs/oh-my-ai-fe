import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 로그인 화면 구성(Owner 확정 요구): 가입이 열리면 폼 아래 Secondary 회원가입 버튼,
// 닫혀 있으면 그 자리에 '가입 준비 중' 안내 하나만 둔다.
async function renderLoginWithSignup(open: boolean) {
  vi.resetModules();
  vi.doMock('@/constants/service-open', () => ({ SERVICE_OPEN: open }));
  const { LoginPage } = await import('@/pages/beta/LoginPage');
  render(
    <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.login]}>
      <Routes>
        <Route path={BETA_ROUTE_PATHS.login} element={<LoginPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('로그인 화면의 회원가입 자리', () => {
  afterEach(() => {
    cleanup();
    vi.doUnmock('@/constants/service-open');
    vi.resetModules();
  });

  it('가입이 열리면 로그인 폼 바로 다음에 Secondary 회원가입 버튼이 있다', async () => {
    await renderLoginWithSignup(true);
    const signup = screen.getByRole('link', { name: '회원가입' });
    expect(signup).toHaveAttribute('href', BETA_ROUTE_PATHS.signup);
    expect(signup).toHaveClass('beta-btn', 'beta-btn-second');
    expect(signup).not.toHaveClass('beta-link');
    const form = screen.getByLabelText('이메일', { exact: true }).closest('form');
    expect(form?.nextElementSibling).toBe(signup);
    expect(screen.queryByText('가입 준비 중')).toBeNull();
    expect(screen.getByRole('button', { name: /로그인|준비 중|확인 중/ })).toHaveClass(
      'beta-btn-primary',
    );
  });

  it('가입이 닫혀 있으면 회원가입 버튼 없이 가입 준비 중 안내 하나만 둔다', async () => {
    await renderLoginWithSignup(false);
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull();
    expect(screen.queryByRole('button', { name: '회원가입' })).toBeNull();
    expect(screen.getAllByText('가입 준비 중')).toHaveLength(1);
  });

  it('이메일 칸 형식 검사를 끄고, 예전 아이디 안내를 유지한다', async () => {
    await renderLoginWithSignup(true);
    const form = screen.getByLabelText('이메일', { exact: true }).closest('form');
    expect(form?.noValidate).toBe(true);
    expect(screen.getByText('예전에 만든 아이디로도 로그인할 수 있어요.')).toBeVisible();
  });
});
