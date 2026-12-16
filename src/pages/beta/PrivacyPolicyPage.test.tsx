import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('privacy policy draft page', () => {
  it('registers the privacy route as a SPA path', () => {
    expect(BETA_ROUTE_PATHS.privacy).toBe('/privacy');
  });

  it('renders the draft status block and marks the page as a draft', () => {
    renderAt('/privacy');
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('초안 — 확정 전 정책이 아니에요');
    expect(screen.getByText('초안')).toBeVisible();
  });

  it('shows the six section headings with the review placeholder and no policy body', () => {
    renderAt('/privacy');
    const main = document.querySelector('main') as HTMLElement;
    for (const title of [
      '수집 항목',
      '이용 목적',
      '보관·삭제',
      '제3자 제공',
      '이용자 권리',
      '문의',
    ]) {
      const heading = within(main).getByRole('heading', { level: 2, name: title });
      expect(heading.nextElementSibling).toHaveTextContent('검토 중');
    }
    expect(within(main).getAllByText('검토 중')).toHaveLength(6);
    // 확정 전에는 보관 기간 숫자나 수집 항목 본문을 쓰지 않는다.
    expect(main.textContent).not.toMatch(/\d+일/);
  });

  it('keeps internal asset strings out of the page body', () => {
    renderAt('/privacy');
    const main = document.querySelector('main') as HTMLElement;
    expect(main.textContent).not.toMatch(/GitHub|oh-my-ai|README|Jira|Confluence|RPL-/);
  });

  it('shows a link to the privacy draft from the landing shell', () => {
    renderAt('/');
    const link = screen.getByRole('link', { name: '개인정보 처리방침(초안)' });
    expect(link).toHaveAttribute('href', BETA_ROUTE_PATHS.privacy);
  });

  it('shows a link to the privacy draft near the apply form in the preparing state', () => {
    renderAt('/beta');
    const link = screen.getByRole('link', { name: '개인정보 처리방침(초안) 보기' });
    expect(link).toHaveAttribute('href', BETA_ROUTE_PATHS.privacy);
    // 링크 추가로 동의 체크박스가 늘지 않는다.
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
});
