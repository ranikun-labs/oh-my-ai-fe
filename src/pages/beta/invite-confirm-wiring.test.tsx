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

const REQUESTS_KEY = 'omai.beta.inviteRequests';

// 확인을 유효로 기록해 둔다(저장된 확인 기록 복원 상태를 만든다).
function seedValidConfirm(token: string) {
  expect(storeInviteToken(token)).toBe(true);
  const confirm = beginInviteAttempt(token, 'confirm');
  expect(confirm).not.toBeNull();
  expect(settleInviteAttempt(token, 'confirm', confirm!.id, { kind: 'confirm_valid' })).toBe(true);
}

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

  // M-01: 수락 결과가 나오면 확인 문구와 수락 버튼을 함께 닫는다. 이 테스트는 수정 전 코드에서 실패해야 한다.
  it.each([
    ['a 4xx failure', { kind: 'failed', status: 400 }],
    ['an accepted result', { kind: 'accepted' }],
  ])('closes the valid notice and the accept button after %s (M-01)', async (_label, result) => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValue({ kind: 'valid' });
    api.acceptInvite.mockResolvedValue(result);
    renderInvite();
    const button = await screen.findByRole('button', { name: '초대 수락' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(api.acceptInvite).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled());
    expect(screen.queryByText(/유효한 초대예요/)).toBeNull();
    expect(screen.getAllByText(/수락 결과/).length).toBeGreaterThan(0);
  });

  // m-03: 확인 재시도 뒤 무효는 무효로만 보여 준다. 수락을 보낸 적이 없으므로 '이미 수락' 안내는 없다.
  it('shows invalid, not the already-accepted notice, when a retried confirm is invalid (m-03)', async () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    api.confirmInvite.mockResolvedValueOnce({ kind: 'retryable' });
    const first = renderInvite();
    await waitFor(() => expect(screen.getByText(/연결이 불안정했어요/)).toBeVisible());
    first.unmount();
    api.confirmInvite.mockResolvedValueOnce({ kind: 'invalid' });
    renderInvite();
    await waitFor(() => expect(screen.getByText('링크를 쓸 수 없습니다.')).toBeVisible());
    expect(screen.queryByText(/이미 수락됐을 수 있어요/)).toBeNull();
    expect(api.acceptInvite).not.toHaveBeenCalled();
  });

  // m-02: 저장된 유효 기록이 복원돼도 수락 API를 쓸 수 없으면 버튼을 켜지 않고 이유를 말한다.
  it('keeps accept disabled with a reason when a restored valid record meets an unavailable API (m-02)', () => {
    expect(storeInviteToken(TOKEN)).toBe(true);
    const confirm = beginInviteAttempt(TOKEN, 'confirm');
    expect(confirm).not.toBeNull();
    expect(settleInviteAttempt(TOKEN, 'confirm', confirm!.id, { kind: 'confirm_valid' })).toBe(
      true,
    );
    api.isAvailable.mockReturnValue(false);
    renderInvite();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
    expect(screen.getByText(/아직 열리지 않아서 지금은 요청을 보내지 않아요/)).toBeVisible();
    expect(screen.queryByText(/유효한 초대예요/)).toBeNull();
    expect(api.confirmInvite).not.toHaveBeenCalled();
  });

  // m-06: 주소 쿼리의 토큰은 토큰으로 쓰지 않고 주소에서 지운다.
  it('ignores a token in the query string and removes it from the address (m-06)', () => {
    window.history.replaceState(null, '', '/invite?token=q-leak-secret');
    renderInvite();
    expect(window.location.search).toBe('');
    expect(window.location.href).not.toContain('q-leak-secret');
    expect(readInviteToken()).toBeNull();
    expect(api.confirmInvite).not.toHaveBeenCalled();
  });

  // R-01: 새로고침 뒤 수락 기록이 진행 중이면 수락 버튼을 켜지 않는다. 수정 전 코드에서는 FAIL이어야 한다.
  it('keeps accept disabled after a reload when the stored accept request is in flight (R-01)', () => {
    seedValidConfirm(TOKEN);
    expect(beginInviteAttempt(TOKEN, 'accept')).not.toBeNull();
    renderInvite();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
    expect(screen.getByText(/처리 상태를 확인할 수 없어요/)).toBeVisible();
    expect(screen.getByText(/현재 상태: 처리 결과 미확인/)).toBeVisible();
    expect(api.acceptInvite).not.toHaveBeenCalled();
  });

  // R-01: 재시도가 소진된 뒤 새로고침해도 수락을 켜지 않는다.
  it('keeps accept disabled after a reload when the retry budget is exhausted (R-01)', async () => {
    seedValidConfirm(TOKEN);
    api.acceptInvite.mockResolvedValue({ kind: 'retryable' });
    const first = renderInvite();
    const button = await screen.findByRole('button', { name: '초대 수락' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(api.acceptInvite).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: '초대 수락' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '초대 수락' }));
    await waitFor(() => expect(api.acceptInvite).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        screen.getByText(/지금은 결과를 확인할 수 없어요|결과를 확인할 수 없어요/),
      ).toBeVisible(),
    );
    first.unmount();

    renderInvite();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
    expect(screen.getByText(/현재 상태: 재시도 소진/)).toBeVisible();
    expect(api.acceptInvite).toHaveBeenCalledTimes(2);
  });

  // R-01: 수락 기록이 완료(done)로 남아 있으면 수락을 켜지 않는다.
  it('keeps accept disabled after a reload when the stored accept request is done (R-01)', () => {
    seedValidConfirm(TOKEN);
    const accept = beginInviteAttempt(TOKEN, 'accept');
    expect(accept).not.toBeNull();
    const raw = JSON.parse(window.sessionStorage.getItem(REQUESTS_KEY) ?? '{}');
    raw[accept!.tokenHash].accept.phase = 'done';
    window.sessionStorage.setItem(REQUESTS_KEY, JSON.stringify(raw));
    renderInvite();
    expect(screen.getByRole('button', { name: /초대 수락/ })).toBeDisabled();
    expect(screen.getByText(/이전 수락 요청이 끝났어요/)).toBeVisible();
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
