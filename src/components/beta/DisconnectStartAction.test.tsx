import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DisconnectStartAction } from '@/components/beta/DisconnectStartAction';

// 테스트에서만 해제 설정과 준비 확인 플래그를 켠다. 가짜 값이다. 운영 상수는 건드리지 않는다.
const nav = vi.hoisted(() => ({ urls: [] as string[] }));

vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return {
    ...actual,
    DISCONNECT_CONFIG: {
      enabled: true,
      clientId: 'client-dev-ai',
      oauthHost: 'https://oauth.example.test',
      startPath: '/disconnect/start',
      consumePath: '/disconnect/consume',
      handoffOrigin: 'https://api.devai.ranikunlabs.com',
    },
  };
});

vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return {
    ...actual,
    flowDeps: () => ({ ...actual.flowDeps(), assign: (url: string) => void nav.urls.push(url) }),
    startFlowDeps: () => ({
      ...actual.startFlowDeps(),
      assign: (url: string) => void nav.urls.push(url),
    }),
  };
});

vi.mock('@/lib/beta-api/wake', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/wake')>();
  return { ...actual, WAKE_FLOW_ENABLED: true };
});

type Reply = { status: number; body?: unknown };

function routeFetch(readyReplies: Reply[], wakeReply: Reply = { status: 202 }) {
  let readyIndex = 0;
  return vi.fn(async (url: string) => {
    if (url.endsWith('/api/v1/auth/ready')) {
      const reply = readyReplies[Math.min(readyIndex, readyReplies.length - 1)];
      readyIndex += 1;
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
      });
    }
    if (url.endsWith('/api/v1/auth/wake')) {
      return new Response(null, { status: wakeReply.status });
    }
    return new Response(null, { status: 500 });
  });
}

const READY = { status: 200, body: { ready: true } };
const NOT_READY = { status: 200, body: { ready: false } };

describe('DisconnectStartAction (flag ON, config set)', () => {
  beforeEach(() => {
    nav.urls.length = 0;
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('goes straight to ① when the first check is already ready', async () => {
    const fetch = routeFetch([READY]);
    vi.stubGlobal('fetch', fetch);
    render(<DisconnectStartAction />);
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() => expect(nav.urls).toHaveLength(1));

    expect(nav.urls[0]).toMatch(/^https:\/\/oauth\.example\.test\/disconnect\/start\?/);
    expect(nav.urls[0]).toContain('clientId=client-dev-ai');
    expect(fetch.mock.calls.map(([url]) => String(url).split('/').pop())).toEqual(['ready']);
  });

  it('waits after wake, then requires a press on 계속 before ①', async () => {
    vi.useFakeTimers();
    // 첫 확인은 준비 안 됨, 3초 뒤 첫 조회는 준비됨.
    const fetch = routeFetch([NOT_READY, READY]);
    vi.stubGlobal('fetch', fetch);
    render(<DisconnectStartAction />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('status')).toHaveTextContent('서버를 깨우는 중입니다. 최대 약 10분');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    // 준비됐지만 자동으로 넘어가지 않는다.
    expect(nav.urls).toHaveLength(0);
    expect(screen.getByRole('button', { name: '계속' })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: '계속' }));
    expect(nav.urls).toHaveLength(1);
    const wakeCalls = fetch.mock.calls.filter(([url]) => String(url).endsWith('/wake'));
    expect(wakeCalls).toHaveLength(1);
  });

  it('shows the rate-limit guidance on a 429 and does not wake or navigate', async () => {
    vi.useFakeTimers();
    const fetch = routeFetch([{ status: 429 }]);
    vi.stubGlobal('fetch', fetch);
    render(<DisconnectStartAction />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('status')).toHaveTextContent('잠시 후 다시 시도');
    expect(nav.urls).toHaveLength(0);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('shows the storage guidance and does not navigate when window.sessionStorage access throws', async () => {
    const fetch = routeFetch([READY]);
    vi.stubGlobal('fetch', fetch);
    const access = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    render(<DisconnectStartAction />);
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('브라우저에 값을 저장하지 못해'),
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      '브라우저에 값을 저장하지 못해 연결 해제를 시작하지 못했어요. 이 사이트의 저장 공간 설정을 확인한 뒤 다시 눌러 주세요. 먼저 Claude에서만 제거할 수도 있어요. 그래도 Dev AI에 허용한 권한은 남아요.',
    );
    expect(nav.urls).toHaveLength(0);
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeEnabled();

    // 저장 공간을 허용한 뒤 다시 누르면 ①로 간다.
    access.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() => expect(nav.urls).toHaveLength(1));
  });

  it('shows the storage guidance and does not navigate when sessionStorage setItem throws (quota)', async () => {
    const fetch = routeFetch([READY]);
    vi.stubGlobal('fetch', fetch);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    render(<DisconnectStartAction />);
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('브라우저에 값을 저장하지 못해'),
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      '브라우저에 값을 저장하지 못해 연결 해제를 시작하지 못했어요',
    );
    expect(nav.urls).toHaveLength(0);
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeEnabled();

    setItem.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() => expect(nav.urls).toHaveLength(1));
  });

  it('shows the storage guidance when removeItem throws before ①, and does not navigate', async () => {
    vi.stubGlobal('fetch', routeFetch([READY]));
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    render(<DisconnectStartAction />);
    fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('브라우저에 값을 저장하지 못해'),
    );
    expect(nav.urls).toHaveLength(0);
    removeItem.mockRestore();
  });

  it('moves focus to the new 연결 해제 시작 button when 계속 is blocked, and keeps focus put otherwise', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', routeFetch([NOT_READY, READY]));
    render(<DisconnectStartAction />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '연결 해제 시작' }));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const cont = screen.getByRole('button', { name: '계속' });
    cont.focus();
    fireEvent.click(cont);
    expect(screen.getByRole('status')).toHaveTextContent('브라우저에 값을 저장하지 못해');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '연결 해제 시작' }));
    setItem.mockRestore();
  });

  it('sends nothing on mount or on render under StrictMode', () => {
    const fetch = routeFetch([READY]);
    vi.stubGlobal('fetch', fetch);
    render(
      <StrictMode>
        <DisconnectStartAction />
      </StrictMode>,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});

// 이메일 이용자는 해제 버튼을 누르기 전에 다음 화면에서 다시 로그인할 수 있음을 알아야 한다(RPL-644 후속).
describe('DisconnectStartAction 재로그인 안내 (버튼 전)', () => {
  const NOTICE = '다음 화면에서 이메일과 비밀번호로 다시 로그인해야 연결을 끊을 수 있어요.';

  beforeEach(() => {
    nav.urls.length = 0;
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the re-login notice before the 연결 해제 시작 button', () => {
    vi.stubGlobal('fetch', routeFetch([READY]));
    render(<DisconnectStartAction />);
    const notice = screen.getByText(NOTICE);
    const button = screen.getByRole('button', { name: '연결 해제 시작' });
    expect(notice.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
