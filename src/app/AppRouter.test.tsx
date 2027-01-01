import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 라우터는 제품 라우트만 렌더한다. 직접 URL 접근(새로고침과 같은 진입)은 각 제품 화면을 그대로 보여 준다.
function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('product routing', () => {
  it('renders the beta landing at root', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Make more of AI.' })).toBeInTheDocument();
  });

  it.each([
    ['/invite', '초대 링크 확인'],
    ['/beta', '계정 만들기'],
  ])('renders %s directly, as on a refresh', (path, text) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: new RegExp(text) })).toBeVisible();
  });

  it('lists available product situations without offering the closed document hub', () => {
    renderAt(BETA_ROUTE_PATHS.features);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Dev AI로 무엇을 할 수 있나요?' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'AI 연결 방법 보기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.connect,
    );
    expect(screen.queryByRole('link', { name: '문서 허브 열기' })).not.toBeInTheDocument();
  });

  it('renders the connect page directly', () => {
    renderAt('/connect');
    expect(screen.getByRole('heading', { level: 1 })).toBeVisible();
  });

  it.each([
    '/ko',
    '/en',
    '/ko/features',
    '/en/features',
    '/app',
    '/app/items',
    '/app/items/folder%2Fitem%201',
    '/app/settings',
    '/zz/none/x',
    // 여는 조건이 맞지 않는 빌드에는 문서 허브가 없다(RPL-633).
    '/documents',
    '/documents/new',
  ])('shows the product not-found page for the Starter or unknown path %s', (path) => {
    renderAt(path);
    expect(screen.getByRole('heading', { name: '페이지를 찾을 수 없어요' })).toBeVisible();
    expect(
      screen.queryByText(/React Product Foundation|Starter App|Sample Items|예시 항목/),
    ).toBeNull();
  });
});
