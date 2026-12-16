import { render, screen, within } from '@testing-library/react';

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

// 접수 OFF(신청 준비 중): 입력 폼과 동의 체크박스는 렌더하지 않는다. 안내 블록과 개인정보 안내 경로만 남는다.
describe('apply page while closed (feature OFF: 신청 준비 중)', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not render the form, the input fields, or the consent checkbox', () => {
    renderBeta();
    expect(document.querySelector('form[aria-label="무료 베타 신청 양식"]')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: '신청 준비 중' })).toBeNull();
  });

  it('shows the closed notice with the waiting status, the guide link, and the privacy path', () => {
    renderBeta();
    expect(screen.getByRole('status')).toHaveTextContent('신청 접수 준비 중');
    expect(screen.getByRole('heading', { name: '접수 시작 시 안내해요' })).toBeVisible();
    expect(
      screen.getByText('지금은 신청을 받지 않아요. 접수가 시작되면 이 화면에서 신청할 수 있어요.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: '그동안 사용 가이드 보기' })).toHaveAttribute(
      'href',
      '/guide',
    );
    expect(screen.getByRole('link', { name: '개인정보 안내 보기' })).toHaveAttribute(
      'href',
      '#notice-title',
    );
  });

  it('keeps the existing privacy notice on the same page so the privacy path resolves', () => {
    renderBeta();
    const notice = document.getElementById('notice-title');
    expect(notice).not.toBeNull();
    expect(notice).toHaveTextContent('신청 안내와 개인정보');
  });

  it('sends nothing, since there is no form to submit', () => {
    renderBeta();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the page contains no email address, mailto, or forbidden phrase', () => {
    renderBeta();
    const main = document.querySelector('main') as HTMLElement;
    expect(main.innerHTML).not.toMatch(/mailto:/i);
    expect(main.textContent).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/);
    expect(main.textContent).not.toContain('Beta 종료 후 30일');
    expect(main.textContent).not.toContain('거절 즉시 삭제');
    expect(within(main).getByRole('heading', { level: 1, name: '무료 베타 신청' })).toBeVisible();
  });
});
