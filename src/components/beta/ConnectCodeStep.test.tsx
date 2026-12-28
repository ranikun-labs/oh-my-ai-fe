import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectCodeStep, resetConnectCodeRecordsForTest } from '@/components/beta/ConnectCodeStep';
import type { ConnectCodeResult, ConsentApi } from '@/lib/beta-api/consent';
import type { ConsentEntry } from '@/lib/beta-api/consent-entry';

// 이 시험은 메모리 기록(requestRecords)이 파일 사이에 새지 않도록 시험마다 새 진입값을 쓴다.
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

  it('보내기가 실패하면 "다시 받기"를 주고, 자동으로 다시 보내지 않는다', async () => {
    const { api, requestConnectCode } = fakeApi(async () => ({
      kind: 'error',
      reason: 'server_busy',
    }));
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('지금은 처리할 수 없어요');
    expect(screen.getByRole('button', { name: '다시 받기' })).toBeEnabled();
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    expect(screen.queryByText(/주소로 코드를 보냈어요/)).toBeNull();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
    requestConnectCode.mockResolvedValueOnce(SENT);
    fireEvent.click(screen.getByRole('button', { name: '다시 받기' }));
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(2);
  });

  it('새로고침하면 메일을 자동으로 보내지 않고 입력칸과 다시 받기를 보인다', async () => {
    const e = entry();
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    const first = render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByText(/주소로 코드를 보냈어요/)).toBeVisible();
    first.unmount();
    // 새로고침은 화면 기록이 없는 새 실행과 같다.
    resetConnectCodeRecordsForTest();
    render(<ConnectCodeStep {...props(api, e)} />);
    expect(await screen.findByRole('button', { name: '다시 받기' })).toBeEnabled();
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
  });

  it('표시를 쓸 수 없으면 자동으로 보내지 않고 다시 받기를 보인다', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const { api, requestConnectCode } = fakeApi(async () => SENT);
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('button', { name: '다시 받기' })).toBeEnabled();
    expect(screen.queryByText(/보냈어요/)).toBeNull();
    expect(requestConnectCode).toHaveBeenCalledTimes(0);
    setItem.mockRestore();
  });

  it('발송 제한 응답이면 오류로 막지 않고, 이미 받은 코드를 넣도록 입력 칸을 보인다', async () => {
    const { api, requestConnectCode } = fakeApi(async () => ({
      kind: 'error',
      reason: 'code_limited',
    }));
    render(<ConnectCodeStep {...props(api, entry())} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '이미 받은 코드가 있으면 입력해 주세요',
    );
    expect(screen.getByLabelText('확인 코드 6자리')).toBeVisible();
    expect(screen.getByRole('button', { name: '다시 받기' })).toBeEnabled();
    expect(requestConnectCode).toHaveBeenCalledTimes(1);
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
  });
});
