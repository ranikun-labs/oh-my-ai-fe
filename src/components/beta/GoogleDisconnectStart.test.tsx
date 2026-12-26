import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GoogleDisconnectStart } from '@/components/beta/GoogleDisconnectStart';

// 해제와 Google을 모두 연 빌드처럼 보이게 한다. 값은 합성이고 요청은 보내지 않는다.
vi.mock('@/lib/beta-api/disconnect-handoff', () => ({
  DISCONNECT_CONFIG: { clientId: 'c1' },
  isDisconnectReady: () => true,
}));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => true,
  buildGoogleStartHref: () => 'https://api.example.test/google/start',
}));

const LABEL = 'Google로 로그인하고 연결 끊기';
const KEY = 'omai.disconnect.google';

function renderLink() {
  render(<GoogleDisconnectStart label={LABEL} />);
  return screen.getByRole('link', { name: LABEL });
}

describe('GoogleDisconnectStart 링크', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    cleanup();
  });

  it('저장이 정상이면 표시를 남기고 기존 링크 동작(이동, 새 탭, 보조 키)을 그대로 둔다', async () => {
    const link = renderLink();
    expect(link).toHaveAttribute('href', 'https://api.example.test/google/start');
    expect(link).not.toHaveAttribute('target');

    // 일반 클릭은 기본 동작(이동)을 막지 않는다.
    let notPrevented = true;
    await act(async () => {
      notPrevented = fireEvent.click(link);
    });
    expect(notPrevented).toBe(true);
    expect(sessionStorage.getItem(KEY)).toMatch(/"step":"login"/);

    // 보조 키·가운데 클릭으로 새 탭을 여는 경우도 기본 동작을 막지 않는다.
    sessionStorage.clear();
    let modifiedNotPrevented = true;
    await act(async () => {
      modifiedNotPrevented = fireEvent.click(link, { ctrlKey: true, button: 0 });
    });
    expect(modifiedNotPrevented).toBe(true);
    expect(sessionStorage.getItem(KEY)).toMatch(/"step":"login"/);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('저장 접근이 막히면 Google로 이동하지 않고 두 문장으로 알린다', async () => {
    const link = renderLink();
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    let notPrevented = true;
    await act(async () => {
      notPrevented = fireEvent.click(link);
    });
    expect(notPrevented).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('브라우저에 값을 저장하지 못해');
    expect(screen.getByRole('status')).not.toHaveTextContent('Claude에서만');
  });
});
