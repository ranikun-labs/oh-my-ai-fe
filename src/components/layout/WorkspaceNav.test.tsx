import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import { vi } from 'vitest';

import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';

const auth = vi.hoisted(() => ({ signedIn: true }));
vi.mock('@/constants/document-hub-open', () => ({ DOCUMENT_HUB_OPEN: true }));
vi.mock('@/lib/beta-api/signed-in', () => ({ useSignedIn: () => auth.signedIn }));

import { BetaLayout } from './BetaLayout';

function tree(path: string) {
  return (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<BetaLayout />}>
          <Route
            path="*"
            element={
              <>
                <label htmlFor="draft">글</label>
                <textarea id="draft" defaultValue="남길 글" />
                <Outlet />
              </>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

function renderAt(path: string) {
  return render(tree(path));
}

beforeEach(() => {
  auth.signedIn = true;
});

describe('workspace navigation', () => {
  it.each([
    [DOCUMENT_HUB_PATHS.create, '문서 허브'],
    [`${BETA_ROUTE_PATHS.connect}/`, 'AI 연결'],
    [`${BETA_ROUTE_PATHS.guide}/`, '지원'],
    [`${BETA_ROUTE_PATHS.settings}/`, '설정'],
  ])('marks the current destination at %s', (path, label) => {
    const { container } = renderAt(path);
    expect(container.querySelector('.beta-landing')).toHaveClass('workspace', 'beta-neutral');
    const nav = screen.getByRole('navigation', { name: '작업 공간' });
    expect(within(nav).getAllByRole('link')).toHaveLength(4);
    expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the content mounted when authentication changes', () => {
    const view = renderAt(DOCUMENT_HUB_PATHS.create);
    const draft = screen.getByRole('textbox', { name: '글' });
    auth.signedIn = false;
    view.rerender(tree(DOCUMENT_HUB_PATHS.create));
    expect(screen.queryByRole('navigation', { name: '작업 공간' })).toBeNull();
    expect(screen.getByRole('textbox', { name: '글' })).toBe(draft);
  });

  it('shows the public shell to signed-out visitors', () => {
    auth.signedIn = false;
    const { container } = renderAt(BETA_ROUTE_PATHS.settings);
    expect(container.querySelector('.beta-landing')).not.toHaveClass('workspace');
    expect(screen.queryByRole('navigation', { name: '작업 공간' })).toBeNull();
    expect(screen.getByRole('navigation', { name: '주요 메뉴' })).toBeVisible();
  });
});
