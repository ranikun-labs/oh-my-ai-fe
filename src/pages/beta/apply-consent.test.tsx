import { render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

function Location() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

// 접수 OFF(기본): 옛 신청 주소는 가입 화면으로 보낸다(RPL-626). 신청 양식과 신청 동의는 보이지 않는다.
// 접수를 다시 연 상태는 apply-consent.enabled.test.tsx가 시험한다.
describe('old apply address while the application is closed', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(['/beta', '/beta/', '/beta#notice-title'])(
    'moves %s to the sign-up page without any request',
    (path) => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      render(
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
          <Location />
        </MemoryRouter>,
      );
      expect(screen.getByTestId('path')).toHaveTextContent('/beta/signup');
      expect(screen.getByRole('heading', { level: 1, name: '계정 만들기' })).toBeVisible();
      expect(document.querySelector('form[aria-label="무료 베타 신청 양식"]')).toBeNull();
      expect(document.body.textContent).not.toMatch(/신청 안내와 개인정보|신청할 수 없어요/);
      expect(document.body.innerHTML).not.toMatch(/mailto:/i);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});
