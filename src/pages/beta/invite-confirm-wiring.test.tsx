import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { betaApi } from '@/lib/beta-api';
import { InvitePage } from '@/pages/beta/InvitePage';
import { readInviteToken, storeInviteToken } from '@/pages/beta/inviteState';

// 확인 연결을 켠 상태에서 확인·수락 결과에 따른 화면을 검증한다.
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
  isAvailable: ReturnType<typeof vi.fn>;
};

const TOKEN = 'tok-confirm-wiring-secret';

function renderInvite() {
  return render(
    <MemoryRouter initialEntries={['/invite']}>
      <InvitePage />
    </MemoryRouter>,
  );
}

describe('invite confirm wiring (R-04, n-1, token exposure)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/invite');
    api.acceptInvite.mockReset();
    api.confirmInvite.mockReset();
    api.isAvailable.mockReset().mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows valid and enables accept only after the server confirms valid:true', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValue({ kind: 'valid' });
    renderInvite();
    await waitFor(() => expect(screen.getByText(/유효한 초대예요/)).toBeVisible());
    expect(screen.getByRole('button', { name: '초대 수락' })).toBeEnabled();
    expect(api.confirmInvite).toHaveBeenCalledTimes(1);
    expect(api.confirmInvite).toHaveBeenCalledWith(TOKEN);
  });

  it('shows only the invalid notice when the server says valid:false, never a success screen', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValue({ kind: 'invalid' });
    renderInvite();
    await waitFor(() => expect(screen.getByText('링크를 쓸 수 없습니다.')).toBeVisible());
    expect(screen.queryByText(/유효한 초대예요/)).toBeNull();
    expect(screen.queryByText(/가입 화면/)).toBeNull();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
  });

  it('keeps accept disabled and sends no accept when confirm only ended in a retryable state (R-04)', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValue({ kind: 'retryable' });
    renderInvite();
    await waitFor(() => expect(screen.getByText(/연결이 불안정했어요/)).toBeVisible());
    const button = screen.getByRole('button', { name: /초대 수락/ });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(api.acceptInvite).not.toHaveBeenCalled();
  });

  it('sends no confirm and no record when the API is unavailable (n-1, flag OFF)', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.isAvailable.mockReturnValue(false);
    renderInvite();
    await act(async () => {});
    expect(api.confirmInvite).not.toHaveBeenCalled();
    expect(api.acceptInvite).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem('omai.beta.inviteRequests')).toBeNull();
  });

  it('shows the blocked notice when the token changed during the confirm request', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockImplementation(async () => {
      // 요청 도중 저장 토큰이 바뀌면 응답을 버리고 차단 안내만 보여 준다(다른 토큰 보존).
      window.sessionStorage.setItem('omai.beta.inviteToken', 'tok-other-replaced');
      return { kind: 'invalid' };
    });
    renderInvite();
    await waitFor(() => expect(screen.getByText(/이 탭에서 처리할 수 없어요/)).toBeVisible());
    expect(screen.queryByText(/유효한 초대예요/)).toBeNull();
    expect(screen.queryByText(/가입 화면/)).toBeNull();
  });

  it('never puts the token into console output or the URL', async () => {
    const logs: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(...args);
      });
    }
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValue({ kind: 'invalid' });
    renderInvite();
    await waitFor(() => expect(screen.getByText('링크를 쓸 수 없습니다.')).toBeVisible());
    expect(JSON.stringify(logs)).not.toContain(TOKEN);
    expect(window.location.href).not.toContain(TOKEN);
    expect(window.location.search).not.toContain(TOKEN);
    // 무효 판정은 종결이므로 저장된 토큰을 지운다(토큰은 어디에도 남지 않는다).
    expect(readInviteToken()).toBeNull();
  });
});
