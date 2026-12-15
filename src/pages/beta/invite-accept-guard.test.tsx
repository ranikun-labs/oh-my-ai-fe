import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { betaApi } from '@/lib/beta-api';
import { InvitePage } from '@/pages/beta/InvitePage';
import {
  beginInviteAttempt,
  readInviteToken,
  settleInviteAttempt,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// 수락 버튼을 켜기 위해 준비 조건만 바꾼다. 1회용 보호 장치(inviteState)는 실제 구현을 그대로 쓴다.
vi.mock('@/pages/beta/inviteState', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/pages/beta/inviteState')>();
  return { ...actual, isAcceptReady: () => true };
});

vi.mock('@/lib/beta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api')>();
  return {
    ...actual,
    betaApi: {
      submitApply: vi.fn(),
      acceptInvite: vi.fn(),
      confirmInvite: vi.fn(),
      isAvailable: () => true,
    },
    SHARED_IDENTITY_AUTH_URL: null,
  };
});

const acceptInvite = betaApi.acceptInvite as unknown as ReturnType<typeof vi.fn>;

// 확인(confirm)이 유효로 기록된 상태를 만든다. 수락은 이 기록이 있어야 시작된다(R-04).
function seedValidToken(token: string) {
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

describe('invite accept guard (M-1)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/invite');
    acceptInvite.mockReset();
  });

  it('sends only one accept request when the button is pressed twice quickly', async () => {
    seedValidToken('tok-guard-double');
    let release: (v: unknown) => void = () => {};
    acceptInvite.mockReturnValue(new Promise((resolve) => (release = resolve)));
    renderInvite();
    const button = screen.getByRole('button', { name: '초대 수락' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(acceptInvite).toHaveBeenCalledTimes(1);
    await act(async () => release({ kind: 'accepted' }));
  });

  it('shows success only and removes the token after accepted', async () => {
    seedValidToken('tok-guard-ok');
    acceptInvite.mockResolvedValue({ kind: 'accepted' });
    renderInvite();
    fireEvent.click(screen.getByRole('button', { name: '초대 수락' }));
    await waitFor(() => expect(screen.getByText('가입 화면 주소는 준비 중이에요.')).toBeVisible());
    expect(screen.queryByText(/무효/)).toBeNull();
    expect(readInviteToken()).toBeNull();
  });

  it('shows the already-accepted recovery notice only after a retry ends in a 4xx', async () => {
    seedValidToken('tok-guard-retry');
    acceptInvite
      .mockResolvedValueOnce({ kind: 'retryable' })
      .mockResolvedValueOnce({ kind: 'failed', status: 400 });
    renderInvite();
    fireEvent.click(screen.getByRole('button', { name: '초대 수락' }));
    await waitFor(() => expect(screen.getByText('잠시 후 다시 수락해 주세요.')).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: '초대 수락' }));
    await waitFor(() => expect(screen.getByText(/이미 수락됐을 수 있어요/)).toBeVisible());
    expect(screen.queryByText('가입 화면 주소는 준비 중이에요.')).toBeNull();
    expect(readInviteToken()).toBeNull();
    expect(acceptInvite).toHaveBeenCalledTimes(2);
  });
});
