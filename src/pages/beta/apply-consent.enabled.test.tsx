// 신청 화면을 '가능' 상태로 가정해 동의 게이트를 검증한다. 실제 전송은 API 스위치(OFF)가 막는다.
import { fireEvent, render, screen } from '@testing-library/react';

import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { betaApi } from '@/lib/beta-api';

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

function renderBeta() {
  window.history.replaceState(null, '', '/beta');
  return render(
    <MemoryRouter initialEntries={['/beta']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('apply consent gate (availability ON, API switch OFF)', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps submit disabled while unchecked, so nothing is sent', async () => {
    const submit = vi.spyOn(betaApi, 'submitApply');
    renderBeta();
    const button = screen.getByRole('button', { name: '신청 준비 중' });
    expect(button).toBeDisabled();
    fireEvent.submit(document.querySelector('form[aria-label="무료 베타 신청 양식"]')!);
    expect(submit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('enables submit only after the consent box is checked, and still sends zero requests (API OFF)', async () => {
    const submit = vi.spyOn(betaApi, 'submitApply');
    renderBeta();
    fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
    const button = screen.getByRole('button', { name: '신청 준비 중' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0].consent).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the privacy draft link in the ON state without adding a checkbox', () => {
    renderBeta();
    expect(screen.getByRole('link', { name: '개인정보 처리방침(초안) 보기' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
});
