import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 공통 헤더 CTA는 가입 가능 여부만 따른다. 신청 접수 플래그가 켜져도 신청을 입구로 보이지 않는다(Open Beta).
describe('header sign-up CTA', () => {
  afterEach(() => {
    vi.doUnmock('@/constants/availability');
    vi.doUnmock('@/lib/beta-api/auth-session');
    vi.doUnmock('@/constants/signup-open');
    vi.resetModules();
  });

  it('shows a disabled preparing button and no application link when sign-up is off', () => {
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '가입 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull();
    expect(screen.queryByRole('link', { name: /신청/ })).toBeNull();
  });

  it('leaves the sign-up entry to the hero button on the home page', () => {
    render(
      <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.landing]}>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('button', { name: '가입 준비 중' })).toBeNull();
    expect(screen.getByRole('button', { name: /로그인/ })).toBeDisabled();
  });

  it.each(['preparing', 'available'] as const)(
    'links to sign-up when it is on (application %s)',
    async (application) => {
      vi.resetModules();
      vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
      vi.doMock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));
      vi.doMock('@/constants/availability', async (importOriginal) => {
        const actual = await importOriginal<typeof import('@/constants/availability')>();
        return { ...actual, BETA_APPLICATION_AVAILABILITY: application };
      });
      const { BetaLayout: OnLayout } = await import('@/components/layout/BetaLayout');
      render(
        <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.guide]}>
          <OnLayout />
        </MemoryRouter>,
      );
      expect(screen.getByRole('link', { name: '회원가입' })).toHaveAttribute(
        'href',
        BETA_ROUTE_PATHS.signup,
      );
      expect(screen.queryByText('가입 준비 중')).toBeNull();
      expect(screen.queryByRole('link', { name: /신청/ })).toBeNull();
    },
  );
});
