import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { LoginPage } from '@/pages/beta/LoginPage';

// 로그인 화면 구성(Owner 확정 요구): 폼 아래 별도 회원가입 버튼, 같은 폭, 로그인은 Primary·회원가입은 Secondary.
describe('로그인 화면의 회원가입 버튼', () => {
  it('로그인 버튼 바로 아래에 Secondary 회원가입 버튼이 있고, 작은 글자 링크가 아니다', () => {
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.login]}>
        <Routes>
          <Route path={BETA_ROUTE_PATHS.login} element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const signup = screen.getByRole('link', { name: '회원가입' });
    expect(signup).toHaveAttribute('href', BETA_ROUTE_PATHS.signup);
    expect(signup).toHaveClass('beta-btn', 'beta-btn-second');
    expect(signup).not.toHaveClass('beta-link');
    const submit = screen.getByRole('button', { name: /로그인|준비 중|확인 중/ });
    expect(submit).toHaveClass('beta-btn-primary');
    // 회원가입 버튼은 로그인 버튼 바로 뒤에 온다.
    expect(submit.compareDocumentPosition(signup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(submit.closest('form')?.contains(signup)).toBe(false);
  });

  it('이메일 칸 형식 검사를 끄고, 예전 아이디 안내를 유지한다', () => {
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.login]}>
        <Routes>
          <Route path={BETA_ROUTE_PATHS.login} element={<LoginPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const form = screen.getByLabelText('이메일', { exact: true }).closest('form');
    expect(form?.noValidate).toBe(true);
    expect(screen.getByText('예전에 만든 아이디로도 로그인할 수 있어요.')).toBeVisible();
  });
});
