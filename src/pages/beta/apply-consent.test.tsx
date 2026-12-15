import { fireEvent, render, screen, within } from '@testing-library/react';

import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

function renderBeta() {
  window.history.replaceState(null, '', '/beta');
  return render(
    <MemoryRouter initialEntries={['/beta']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('apply consent (feature OFF: 신청 준비 중)', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts with the required consent checkbox unchecked', () => {
    renderBeta();
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    expect(consent).not.toBeChecked();
    expect(consent).toBeRequired();
  });

  it('explains the required consent through a linked hint while unchecked', () => {
    renderBeta();
    const hint = document.getElementById('apply-consent-hint');
    expect(hint).toHaveTextContent('동의해야 신청할 수 있어요.');
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    expect(consent).toHaveAttribute('aria-describedby', 'apply-consent-hint');
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });

  it('keeps submit disabled and sends nothing even after the box is checked (feature OFF)', async () => {
    renderBeta();
    fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
    expect(document.getElementById('apply-consent-hint')).toBeNull();
    fireEvent.submit(document.querySelector('form[aria-label="무료 베타 신청 양식"]')!);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the consent summary names the items, purpose, retention cap, and no marketing use', () => {
    renderBeta();
    const label = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }).closest('label')!;
    expect(label).toHaveTextContent('이메일·이름(필수)과 사용 목적(선택)');
    expect(label).toHaveTextContent('신청 검토와 초대 안내');
    expect(label).toHaveTextContent('최대 90일');
    expect(label).toHaveTextContent('마케팅에는 쓰지 않아요');
  });

  it('the apply page contains no email address, mailto, or forbidden phrase', () => {
    renderBeta();
    const main = document.querySelector('main') as HTMLElement;
    expect(main.innerHTML).not.toMatch(/mailto:/i);
    expect(main.textContent).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
    expect(main.textContent).not.toContain('Beta 종료 후 30일');
    expect(main.textContent).not.toContain('거절 즉시 삭제');
    expect(within(main).getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });
});
