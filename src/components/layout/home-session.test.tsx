import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';

const auth = vi.hoisted(() => {
  let status = 'signed_out';
  const listeners = new Set<(status: string) => void>();
  return {
    restoreSession: vi.fn(),
    getRefreshIssue: vi.fn(),
    getStatus: () => status,
    subscribe: (listener: (status: string) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setStatus: (next: string) => {
      status = next;
      listeners.forEach((listener) => listener(next));
    },
    logout: vi.fn(),
  };
});
vi.mock('@/constants/document-hub-open', () => ({ DOCUMENT_HUB_OPEN: true }));
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));
vi.mock('@/lib/beta-api/auth-session', () => ({ DEVAI_LOGIN_TARGET: 'ready' }));
vi.mock('@/lib/devai-auth', () => ({ devAiAuth: auth }));

import { BetaLayout } from './BetaLayout';
import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';

function showHome() {
  return render(
    <MemoryRouter initialEntries={[BETA_ROUTE_PATHS.landing]}>
      <Routes>
        <Route element={<BetaLayout />}>
          <Route index element={<BetaLandingPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.setStatus('signed_out');
  auth.getRefreshIssue.mockReturnValue(null);
});

describe('홈 세션 확인', () => {
  it('확인 중 가입 입구를 보이지 않고 비로그인이 확인되면 가입과 로그인을 보인다', async () => {
    let finish!: (value: boolean) => void;
    auth.restoreSession.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    showHome();
    const { pendingRestore } = await import('@/lib/beta-api/signed-in');
    expect(pendingRestore()).not.toBeNull();
    expect(screen.queryByRole('link', { name: /무료로 시작하기|가입하기|로그인/ })).toBeNull();
    await act(async () => finish(false));
    expect(screen.getByRole('link', { name: '무료로 시작하기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.signup,
    );
    expect(
      within(screen.getByRole('navigation')).getByRole('link', { name: '로그인' }),
    ).toHaveAttribute('href', BETA_ROUTE_PATHS.login);
  });

  it('복원되면 홈과 헤더에 문서 허브 및 계정을 보인다', async () => {
    auth.restoreSession.mockImplementation(async () => {
      auth.setStatus('signed_in');
      return true;
    });
    showHome();
    expect(await screen.findByRole('link', { name: '문서 허브' })).toHaveAttribute(
      'href',
      DOCUMENT_HUB_PATHS.home,
    );
    expect(screen.getAllByRole('link', { name: '문서 허브 열기' })).toHaveLength(2);
    expect(screen.getByRole('link', { name: '내 계정' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.settings,
    );
    expect(screen.queryByRole('link', { name: '가입하기' })).toBeNull();
  });

  it('로그아웃이 미정이면 허브를 숨기고 완료되면 이전 로그인 표시를 버린다', async () => {
    auth.setStatus('signed_in');
    let finish!: (value: { kind: string }) => void;
    auth.logout.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    auth.restoreSession.mockResolvedValue(false);
    showHome();
    expect(screen.getByRole('link', { name: '문서 허브' })).toBeVisible();
    const { logOut } = await import('@/lib/beta-api/signed-in');
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = logOut();
    });
    expect(screen.queryByRole('link', { name: '문서 허브' })).toBeNull();
    await act(async () => {
      auth.setStatus('signed_out');
      finish({ kind: 'ok' });
      await pending;
    });
    await screen.findByRole('link', { name: '무료로 시작하기' });
    expect(screen.queryByRole('link', { name: '문서 허브' })).toBeNull();
  });

  it('확인 실패 후 다시 확인할 수 있다', async () => {
    auth.getRefreshIssue.mockReturnValue({ kind: 'unavailable' });
    auth.restoreSession.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    showHome();
    expect(await screen.findByText(/로그인 상태를 확인하지 못했어요/)).toBeVisible();
    expect(screen.getAllByRole('link', { name: '로그인하기' }).length).toBeGreaterThan(0);
    auth.getRefreshIssue.mockReturnValue(null);
    fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: '무료로 시작하기' })).toBeVisible(),
    );
    expect(auth.restoreSession).toHaveBeenCalledTimes(2);
  });
});
