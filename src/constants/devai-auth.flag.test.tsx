import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { CONNECTION_STATE_GUIDE } from '@/constants/availability';
import { APPLY_INVITE_ENTRY_VISIBLE, DEVAI_AUTH_ENABLED } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 플래그 꺼짐(기본) 회귀와 켜짐 경로. 켜짐은 모듈 목으로 주입한다.
describe('Dev AI 인증 플래그 꺼짐(기본)', () => {
  it('기본값은 꺼짐이고 신청 진입이 그대로 보인다', async () => {
    expect(DEVAI_AUTH_ENABLED).toBe(false);
    expect(APPLY_INVITE_ENTRY_VISIBLE).toBe(true);
    expect(CONNECTION_STATE_GUIDE[0]).toBe('승인됨: 베타 신청이 승인된 상태');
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
  });
});

describe('Dev AI 인증 플래그 켜짐 경로', () => {
  beforeEach(() => {
    vi.resetModules();
    // 스위치 원본만 켠다. APPLY_INVITE_ENTRY_VISIBLE는 목 없이 실제로 계산된다.
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
  });
  afterEach(() => {
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.doUnmock('@/constants/availability');
    vi.resetModules();
  });

  it('진입 표시 여부는 스위치에서 실제로 계산된다', async () => {
    const mod = await import('@/constants/devai-auth');
    expect(mod.DEVAI_AUTH_ENABLED).toBe(true);
    expect(mod.APPLY_INVITE_ENTRY_VISIBLE).toBe(false);
  });

  it('접수가 열려 있어도(applyOpen) 홈 1차 버튼은 신청이 아니라 가이드다', async () => {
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
    expect(heroLinks).not.toContain(BETA_ROUTE_PATHS.beta);
    expect(heroLinks).toContain(BETA_ROUTE_PATHS.guide);
    expect(screen.queryByText('무료 베타 신청')).toBeNull();
    expect(screen.queryByText('신청 접수 중')).toBeNull();
  });

  it('헤더에서 신청 CTA를 빼되 다른 메뉴는 유지한다', async () => {
    const { BetaLayout } = await import('@/components/layout/BetaLayout');
    render(
      <MemoryRouter>
        <BetaLayout />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('link', { name: '신청 안내 보기' })).toBeNull();
    expect(screen.queryByRole('link', { name: '무료 베타 신청' })).toBeNull();
    expect(screen.getByRole('link', { name: '사용 가이드' })).toBeInTheDocument();
  });

  it('홈에서 신청·초대 CTA와 접수 문구를 빼고 가입을 가능하다고 보이게 하지 않는다', async () => {
    const { BetaLandingPage } = await import('@/pages/beta/BetaLandingPage');
    render(
      <MemoryRouter>
        <BetaLandingPage />
      </MemoryRouter>,
    );
    const toApply = screen
      .queryAllByRole('link')
      .filter((a) => a.getAttribute('href') === BETA_ROUTE_PATHS.beta);
    expect(toApply.map((a) => a.textContent)).not.toContain('베타 신청 안내');
    expect(toApply.map((a) => a.textContent)).not.toContain('무료 베타 신청');
    expect(screen.queryByText('신청 접수 준비 중')).toBeNull();
    expect(screen.queryByText('신청 접수 중')).toBeNull();
    expect(screen.getAllByText('가입 기능 준비 중').length).toBeGreaterThan(0);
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
