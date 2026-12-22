// 신청 기능 ON(availability available)에서 홈과 결과 화면의 문구가 접수 전 표현을 쓰지 않는지 검사한다.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { BetaResultPage } from '@/pages/beta/BetaResultPage';

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

describe('ON copy follows the apply availability', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('home does not present the open application as an entry and does not say 접수 준비 중 or 열리지 않음', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <AppRouter />
      </MemoryRouter>,
    );
    const main = document.querySelector('main') as HTMLElement;
    expect(main.textContent).toContain('시작 방법');
    expect(main.textContent).not.toContain('신청');
    expect(main.textContent).not.toMatch(/접수 준비 중|아직 열리지 않|접수가 시작되면/);
    expect(screen.queryByRole('link', { name: '무료 베타 신청' })).toBeNull();
  });

  it('the result page never says that acceptance is closed when the result cannot be shown', () => {
    render(
      <MemoryRouter>
        <BetaResultPage view="unavailable" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      '신청 결과를 이 화면에서 확인할 수 없어요',
    );
    expect(document.body.textContent).not.toMatch(/열리지 않|접수 준비 중|접수 여부를/);
  });
});
