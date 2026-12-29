import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectCodeStep, resetConnectCodeRecordsForTest } from '@/components/beta/ConnectCodeStep';
import { recoverFromUnauthenticated, signOut } from '@/lib/beta-api/auth-session';
import type { ConnectCodeResult, ConsentApi } from '@/lib/beta-api/consent';
import type { ConsentEntry } from '@/lib/beta-api/consent-entry';

vi.mock('@/lib/beta-api/auth-session', () => ({
  recoverFromUnauthenticated: vi.fn(),
  signOut: vi.fn(async () => undefined),
}));

// 시험마다 새 연결 요청을 쓴다. 저장 표시와 메모리 기록이 시험 사이에 새지 않게 한다.
let seq = 0;
const entry = (): ConsentEntry => {
  seq += 1;
  return { clientId: 'c1', interactionUid: `u${seq}`, bindingHash: 'a'.repeat(64) };
};
const SENT: ConnectCodeResult = {
  kind: 'sent',
  maskedEmail: 'a***@example.test',
  expiresIn: 300,
  resendAfter: 60,
};
const UNAUTH: ConnectCodeResult = { kind: 'error', reason: 'unauthenticated' };

function fakeApi(request: () => Promise<ConnectCodeResult>) {
  const requestConnectCode = vi.fn(request);
  const confirmConnectCode = vi.fn(async () => ({ kind: 'verified' as const }));
  return {
    api: { requestConnectCode, confirmConnectCode } as unknown as ConsentApi,
    requestConnectCode,
    confirmConnectCode,
  };
}

function props(api: ConsentApi, e: ConsentEntry) {
  return {
    api,
    entry: e,
    onVerified: vi.fn(),
    onFailure: vi.fn(),
    onSignedOut: vi.fn(),
  };
}

describe('연결 확인 코드 화면의 자동 발송', () => {
  beforeEach(() => {
    vi.useRealTimers();
    resetConnectCodeRecordsForTest();
    sessionStorage.clear();
    vi.mocked(recoverFromUnauthenticated).mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('들어오면 한 번만 보내고, 응답 전에는 보냈다고 하지 않는다', async () => {
    let resolve: (r: ConnectCodeResult) => void = () => {};
    const { api, requestConnectCode } = fakeApi(
      () => new Promise<ConnectCodeResult>((r) => (resolve = r)),
    );
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('status')).toHaveTextContent('코드를 보내는 중이에요.');
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(screen.queryByRole('button', { name: '확인 코드 받기' })).toBeNull();
    await act(async () => resolve(SENT));
    expect(await screen.findByText(/a\*\*\*@example\.test 주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('발송 중에는 제출 버튼을 확인 중으로 보이지 않는다', async () => {
    let resolve: (r: ConnectCodeResult) => void = () => {};
    const { api } = fakeApi(() => new Promise<ConnectCodeResult>((r) => (resolve = r)));
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('status')).toHaveTextContent('코드를 보내는 중이에요.');
    expect(screen.queryByRole('button', { name: '확인 중' })).toBeNull();
    expect(screen.getByRole('button', { name: '코드 확인하기' })).toBeVisible();
    await act(async () => resolve(SENT));
  });

  it('StrictMode의 이중 실행에서도 한 번만 보낸다', async () => {
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    render(
      <StrictMode>
        <ConnectCodeStep {...props(api, entry())} />
      </StrictMode>,
    );
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('화면을 떠났다 돌아와도 다시 보내지 않고, 받은 상태를 그대로 보인다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    first.unmount();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('401 뒤 갱신과 재요청으로 받은 결과를 기록하고, 돌아와도 갱신·요청을 다시 하지 않는다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => UNAUTH);
    requestConnectCode.mockResolvedValueOnce(UNAUTH).mockResolvedValueOnce(SENT);
    vi.mocked(recoverFromUnauthenticated).mockResolvedValue('refreshed');
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(2);
    expect(recoverFromUnauthenticated).toHaveBeenCalledTimes(1);
    first.unmount();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(2);
    expect(recoverFromUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('401 갱신 뒤 재요청이 429면 새 코드 받기가 켜지고 입력칸이 보인다', async () => {
    const { api, requestConnectCode } = fakeApi(async () => UNAUTH);
    requestConnectCode.mockResolvedValueOnce(UNAUTH).mockResolvedValueOnce({
      kind: 'error',
      reason: 'code_limited',
    });
    vi.mocked(recoverFromUnauthenticated).mockResolvedValue('refreshed');
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이미 받은 코드가 있으면 입력해 주세요',
    );
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
  });

  it('401 갱신이 503으로 실패하면 새 코드 받기가 켜진다', async () => {
    const { api } = fakeApi(async () => UNAUTH);
    vi.mocked(recoverFromUnauthenticated).mockResolvedValue({ reason: 'server_busy' });
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 처리할 수 없어요');
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(screen.queryByText(/주소로 코드를 보냈어요/)).toBeNull();
  });

  it('새로고침하면 메일을 자동으로 보내지 않고, 새로 보내지 않았다고 알린다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    first.unmount();
    // 새로고침은 화면 기록이 없는 새 실행과 같다.
    resetConnectCodeRecordsForTest();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(
      await screen.findByText(
        '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('표시를 쓸 수 없으면 자동으로 보내지 않고 같은 안내를 보인다', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(
      await screen.findByText(
        '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.',
      ),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(requestConnectCode).toHaveBeenCalledTimes(0);
    setItem.mockRestore();
  });

  it('떠났다 돌아온 시점이 표시 이름 계산 중이어도 진행 중인 요청을 이어받고 한 번만 보낸다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    first.unmount();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('다시 받기 대기는 응답을 받은 시각부터 센다', async () => {
    // 가짜 타이머 대신 Date.now만 바꾼다. 표시 이름 계산(비동기 해시)은 실제 시간에 맡긴다.
    const clock = { now: 1_000_000 };
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
    try {
      let resolve: (r: ConnectCodeResult) => void = () => {};
      const { api, requestConnectCode } = fakeApi(
        () => new Promise<ConnectCodeResult>((r) => (resolve = r)),
      );
      render(<ConnectCodeStep {...props(api, entry())} />);
      // 표시 이름 계산이 끝나 요청이 나간 뒤, 10초가 지나고 응답을 받는다. 대기 60초는 응답을 받은 시각부터 센다.
      await waitFor(() => expect(requestConnectCode).toHaveBeenCalledTimes(1));
      clock.now += 10_000;
      resolve(SENT);
      expect(await screen.findByText(/60초 뒤에 새 코드를 받을 수 있어요/)).toBeVisible();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('허용은 자동으로 하지 않는다. 코드를 확인한 뒤에도 onVerified는 확인 결과에서만 부른다', async () => {
    const { api, confirmConnectCode } = fakeApi(async () => SENT);
    const p = props(api, entry());
    render(<ConnectCodeStep {...p} />);
    expect(await screen.findByLabelText('확인 코드 6자리')).toBeVisible();
    expect(confirmConnectCode).toHaveBeenCalledTimes(0);
    expect(p.onVerified).toHaveBeenCalledTimes(0);
    fireEvent.change(screen.getByLabelText('확인 코드 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '코드 확인하기' }));
    await waitFor(() => expect(p.onVerified).toHaveBeenCalledTimes(1));
    expect(confirmConnectCode).toHaveBeenCalledTimes(1);
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('연결 확인 코드 기록의 수명', () => {
  beforeEach(() => {
    resetConnectCodeRecordsForTest();
    sessionStorage.clear();
    vi.mocked(recoverFromUnauthenticated).mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('코드 확인에 성공한 기록은 돌아와도 보냈다고 하지 않고, 다시 보내지 않는다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const p = props(api, e);
    const first = render(<ConnectCodeStep {...p} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('확인 코드 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '코드 확인하기' }));
    await waitFor(() => expect(p.onVerified).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(
      await screen.findByText(
        '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('expiresIn이 지난 기록은 돌아오면 보냈다고 하지 않고, 다시 보내지 않는다', async () => {
    const clock = { now: 1_000_000 };
    vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    first.unmount();
    clock.now += 301_000;
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(
      await screen.findByText(
        '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeEnabled();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('로그아웃으로 끝난 결과는 기록에 남기지 않아, 돌아와도 다시 로그아웃 처리하지 않는다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => UNAUTH);
    vi.mocked(recoverFromUnauthenticated).mockResolvedValue('signed_out');
    const p = props(api, e);
    const first = render(<ConnectCodeStep {...p} />);
    await waitFor(() => expect(p.onSignedOut).toHaveBeenCalledTimes(1));
    first.unmount();
    render(<ConnectCodeStep {...p} />);
    expect(
      await screen.findByText(
        '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.',
      ),
    ).toBeVisible();
    expect(p.onSignedOut).toHaveBeenCalledTimes(1);
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });
});
