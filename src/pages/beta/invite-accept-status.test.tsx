import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { betaApi } from '@/lib/beta-api';
import { InvitePage } from '@/pages/beta/InvitePage';
import {
  beginInviteAttempt,
  settleInviteAttempt,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// 수락 응답 코드별 안내(BE 계약 확정분). 확인(confirm) 처리는 건드리지 않는다.
vi.mock('@/constants/beta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/beta-api')>();
  return { ...actual, BETA_PUBLIC_API_ENABLED: true };
});

vi.mock('@/lib/beta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api')>();
  return {
    ...actual,
    betaApi: {
      submitApply: vi.fn(),
      acceptInvite: vi.fn(),
      confirmInvite: vi.fn(),
      isAvailable: vi.fn(() => true),
    },
    SHARED_IDENTITY_AUTH_URL: null,
  };
});

const api = betaApi as unknown as {
  acceptInvite: ReturnType<typeof vi.fn>;
  confirmInvite: ReturnType<typeof vi.fn>;
};

const TOKEN = 'tok-accept-status';

function seedValidConfirm(token: string) {
  expect(storeInviteToken(token)).toBe(true);
  const confirm = beginInviteAttempt(token, 'confirm');
  expect(confirm).not.toBeNull();
  expect(settleInviteAttempt(token, 'confirm', confirm!.id, { kind: 'confirm_valid' })).toBe(true);
}

function renderInvite() {
  return render(
    <MemoryRouter initialEntries={['/invite']}>
      <InvitePage />
    </MemoryRouter>,
  );
}

async function pressAccept() {
  const button = await screen.findByRole('button', { name: '초대 수락' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe('accept response codes map to the BE contract (FAIL before the fix)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/invite');
    api.acceptInvite.mockReset();
    api.confirmInvite.mockReset();
  });

  it('400: invalid invite with the operator guidance and no retry button', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'failed', status: 400 });
    renderInvite();
    await pressAccept();
    await waitFor(() =>
      expect(
        screen.getByText('초대가 유효하지 않습니다. 운영자에게 새 초대를 요청하세요.'),
      ).toBeVisible(),
    );
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
  });

  it('404: feature unavailable copy, never shown as an invalid invite', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'failed', status: 404 });
    renderInvite();
    await pressAccept();
    await waitFor(() => expect(screen.getByText('지금은 이용할 수 없습니다.')).toBeVisible());
    expect(screen.queryByText(/무효/)).toBeNull();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
  });

  it('403: general error with inquiry guidance, never shown as an invalid invite', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'failed', status: 403 });
    renderInvite();
    await pressAccept();
    await waitFor(() => expect(screen.getByText(/요청을 처리하지 못했어요/)).toBeVisible());
    expect(screen.queryByText(/무효/)).toBeNull();
    expect(screen.queryByText(/support@/)).toBeNull();
  });

  it('500: retry guidance, a manual retry is allowed, and no automatic resend happens', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'retryable' });
    renderInvite();
    await pressAccept();
    await waitFor(() => expect(screen.getByText('잠시 후 다시 시도해 주세요.')).toBeVisible());
    // 자동 재전송 금지: 잠시 기다려도 두 번째 요청이 나가지 않는다.
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(api.acceptInvite).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeEnabled();
    // 수동 재시도는 기존 일회용 가드를 그대로 거친다.
    fireEvent.click(screen.getByRole('button', { name: /초대 수락/ }));
    await waitFor(() => expect(api.acceptInvite).toHaveBeenCalledTimes(2));
  });

  it('never shows the response body text, whatever the failure', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'failed', status: 404 });
    renderInvite();
    await pressAccept();
    await waitFor(() => expect(screen.getByText('지금은 이용할 수 없습니다.')).toBeVisible());
    expect(document.body.textContent).not.toContain('SECRET-BODY-ERROR');
  });
});
