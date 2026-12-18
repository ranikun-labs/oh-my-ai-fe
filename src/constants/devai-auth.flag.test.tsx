import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { CONNECTION_STATE_GUIDE } from '@/constants/availability';
import { APPLY_INVITE_ENTRY_VISIBLE, DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 인증 스위치 켜짐(RPL-446, 2026-12-18 Owner 활성화 승인). 신청·초대 입구는 스위치와 무관하게 유지되어야 한다.
describe('Dev AI 인증 스위치 기본값', () => {
  it('기본값은 켜짐이고 신청·초대 진입이 보인다', async () => {
    expect(DEVAI_AUTH_ENABLED).toBe(true);
    expect(APPLY_INVITE_ENTRY_VISIBLE).toBe(true);
    expect(CONNECTION_STATE_GUIDE[0]).toBe('가입 완료: 이메일 인증을 마치고 가입이 끝난 상태');
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '신청 안내 보기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.beta,
    );
    expect(screen.getByRole('link', { name: '사용 가이드' })).toBeInTheDocument();
  });
});

describe('Dev AI 인증 스위치 켜짐 경로(모듈 목으로 주입)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
  });
  afterEach(() => {
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.doUnmock('@/constants/availability');
    vi.doUnmock('@/lib/beta-api/auth-session');
    vi.resetModules();
  });

  it('스위치를 켜도 신청·초대 진입 표시는 유지된다', async () => {
    const mod = await import('@/constants/devai-auth');
    expect(mod.DEVAI_AUTH_ENABLED).toBe(true);
    expect(mod.APPLY_INVITE_ENTRY_VISIBLE).toBe(true);
  });

  it('접수가 열려 있으면 홈 1차 버튼은 신청이고 신청 입구가 유지된다', async () => {
    vi.doMock('@/constants/availability', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/constants/availability')>();
      return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
    });
    const { BetaLandingPage } = await import('@/pages/beta/BetaLandingPage');
    render(
      <MemoryRouter>
        <BetaLandingPage />
      </MemoryRouter>,
    );
    const hero = screen.getByRole('heading', { level: 1 }).closest('.beta-hero') as HTMLElement;
    const heroLinks = Array.from(hero.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(heroLinks).toContain(BETA_ROUTE_PATHS.beta);
    expect(heroLinks).toContain(BETA_ROUTE_PATHS.guide);
    expect(screen.getAllByText('무료 베타 신청').length).toBeGreaterThan(0);
    expect(screen.getAllByText('신청 접수 중').length).toBeGreaterThan(0);
    expect(screen.queryByText('가입 기능 준비 중')).toBeNull();
  });

  it('접수 준비 중이면 신청 안내 입구와 준비 중 문구가 보인다', async () => {
    const { BetaLandingPage } = await import('@/pages/beta/BetaLandingPage');
    render(
      <MemoryRouter>
        <BetaLandingPage />
      </MemoryRouter>,
    );
    const toApply = screen
      .queryAllByRole('link')
      .filter((a) => a.getAttribute('href') === BETA_ROUTE_PATHS.beta);
    expect(toApply.map((a) => a.textContent)).toContain('베타 신청 안내');
    expect(screen.getAllByText('신청 접수 준비 중').length).toBeGreaterThan(0);
    expect(screen.queryByText('신청 접수 중')).toBeNull();
  });

  it('헤더에 신청 입구와 다른 메뉴가 함께 보인다', async () => {
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '신청 안내 보기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.beta,
    );
    expect(screen.getByRole('link', { name: '사용 가이드' })).toBeInTheDocument();
  });

  it('Dev AI 로그인 클라이언트를 쓸 수 있으면 헤더에 로그인 입구와 신청 입구가 함께 보인다', async () => {
    vi.doMock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'devai-auth:login' }));
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.login,
    );
    expect(screen.getByRole('link', { name: '신청 안내 보기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.beta,
    );
    expect(screen.queryByText('로그인 준비 중')).toBeNull();
  });

  it("연결 상태 안내의 '승인됨' 문구를 가입 완료로 바꾼다", async () => {
    const { CONNECTION_STATE_GUIDE: guide } = await import('@/constants/availability');
    const { CONNECTION_STATE_FIRST_LINE_AUTH } = await import('@/constants/devai-auth-copy');
    expect(guide[0]).toBe(CONNECTION_STATE_FIRST_LINE_AUTH);
    expect(guide.join('\n')).not.toContain('승인됨');
  });

  it('신청·초대 라우트는 지우지 않는다', () => {
    expect(BETA_ROUTE_PATHS.beta).toBe('/beta');
    expect(BETA_ROUTE_PATHS.inviteHome).toBe('/invite');
  });
});
