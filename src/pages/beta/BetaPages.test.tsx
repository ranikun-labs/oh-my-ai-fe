// RPL-446: 인증 스위치가 켜졌으므로(2026-12-18) 이 파일의 기존 계약 시험(꺼짐 경로: 3개 값 진입·기존 보관소·준비 중 문구)을
// 서버의 해제 기능이 열린 빌드를 시험한다. 기본(꺼짐)은 constants/signup-switch.test.tsx에 있다.
vi.hoisted(() => vi.stubEnv('VITE_DEVAI_DISCONNECT_ENABLED', 'true'));

// 꺼짐으로 고정한다. 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

// 해제 시작 클릭이 실제 이동(최상위 이동)을 어느 주소로 요청하는지만 본다. jsdom은 이동하지 않는다.
const assign = vi.hoisted(() => vi.fn());
vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return { ...actual, flowDeps: () => ({ ...actual.flowDeps(), assign }) };
});

import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('beta landing readiness states', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('shows login as disabled with a preparing label and no fake sign-in', () => {
    renderAt('/');
    const login = screen.getByRole('button', { name: /로그인/ });
    expect(login).toBeDisabled();
    expect(within(login).getByText('준비 중')).toBeVisible();
    expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
  });

  it('sends the old apply address to the sign-up page while the feature is off', () => {
    renderAt('/beta');
    expect(screen.getByRole('heading', { level: 1, name: '계정 만들기' })).toBeVisible();
    for (const button of screen.getAllByRole('button', { name: '가입 준비 중' }))
      expect(button).toBeDisabled();
    expect(screen.queryByLabelText('이름')).toBeNull();
    expect(screen.queryByRole('button', { name: '신청 준비 중' })).toBeNull();
  });

  it('never shows the received message while the apply API is not live', () => {
    renderAt('/beta/result');
    expect(
      screen.getByRole('heading', { name: '신청 결과를 이 화면에서 확인할 수 없어요' }),
    ).toBeVisible();
    expect(screen.queryByText('접수되었습니다')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(
      '접수가 닫혔다는 뜻이 아니라, 이 화면에서 결과를 보여 줄 수 없다는 뜻이에요',
    );
    expect(screen.queryByText(/잠시 후 다시 시도/)).toBeNull();
    expect(screen.getByText(/이메일 인증을 마친 뒤 로그인해요/)).toBeVisible();
    expect(
      screen.getByText(/로그인한 계정으로 Claude에 커스텀 커넥터를 등록하고 허용해요/),
    ).toBeVisible();
  });

  it('keeps invite acceptance disabled and explains the single use and the sign-up step', () => {
    renderAt('/invite');
    expect(screen.getByRole('heading', { name: '초대 링크 확인' })).toBeVisible();
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/초대가 1회 사용돼요/)).toBeVisible();
    expect(screen.getByText(/가입·로그인 화면으로 이어져요/)).toBeVisible();
    expect(screen.getByRole('link', { name: '로그인 화면으로 이동' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('shows only the valid or invalid states, with the invalid copy and inquiry guidance', () => {
    renderAt('/invite');
    expect(screen.getByText('링크를 쓸 수 없습니다.')).toBeVisible();
    expect(screen.getByText(/문의 채널/)).toBeVisible();
    expect(screen.queryByText(/만료됨|이미 사용됨|재발급/)).toBeNull();
  });

  it('sets a no-referrer policy only while the invite screen is mounted', () => {
    const { unmount } = renderAt('/invite');
    expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute(
      'content',
      'no-referrer',
    );
    unmount();
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
  });

  it('clears the token from the address bar on entry and never renders it', () => {
    window.history.replaceState(null, '', '/invite#t=secret-token-value');
    const spy = vi.spyOn(window.history, 'replaceState');
    renderAt('/invite');
    expect(spy).toHaveBeenCalledWith(null, '', '/invite');
    expect(screen.queryByText(/secret-token-value/)).toBeNull();
    spy.mockRestore();
  });

  it('does not read or store a token from the removed /invite/:token path', () => {
    renderAt('/invite/xyz');
    expect(window.sessionStorage.length).toBe(0);
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBeNull();
    expect(screen.queryByRole('heading', { name: '초대 링크 확인' })).toBeNull();
    // 제품 Not Found 문구로 바뀌었다(Starter 문구 제거). 토큰 미저장 검사는 그대로 둔다.
    expect(screen.getByText('페이지를 찾을 수 없어요')).toBeVisible();
  });

  it('shows login as preparing when no account service URL is configured', () => {
    renderAt('/login');
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /계정 서비스로 계속/ })).toBeNull();
  });

  it('redirects the old /status address to the availability section of /connect', () => {
    renderAt('/status');
    expect(screen.getByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(document.getElementById('availability')).not.toBeNull();
    expect(screen.getByRole('row', { name: /Remote MCP 서버/ })).toBeVisible();
    expect(screen.getByText(/실시간 상태가 아니에요/)).toBeVisible();
  });

  it('redirects the old /oauth/disconnect address to the disconnect section of /connect', () => {
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(document.getElementById('disconnect')).not.toBeNull();
    const start = screen.getByRole('button', { name: '연결 해제 시작' });
    expect(start).toBeEnabled();
    assign.mockClear();
    fireEvent.click(start);
    // ①은 OAuth 호스트의 /disconnect/start 로 최상위 이동 한 번만 한다. 서버 준비 확인(wake)은 거치지 않는다.
    expect(assign).toHaveBeenCalledTimes(1);
    const target = new URL(assign.mock.calls[0][0] as string);
    expect(target.origin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(target.pathname).toBe('/disconnect/start');
    expect(target.searchParams.get('clientId')).toBe('devai-claude');
    expect(target.searchParams.get('disconnectKey')).toMatch(/^[0-9a-f]{64}$/);
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('describes the home use cases as being prepared until the connection is verified', () => {
    const { container } = renderAt('/');
    const moments = container.querySelector<HTMLElement>(
      'section[aria-labelledby="moments-title"]',
    );
    expect(moments).not.toBeNull();
    expect(moments!.querySelector('h2')).toHaveTextContent('준비하고 있습니다');
    expect(moments!.textContent).not.toMatch(/연결돼요|사용할 수 있어요|사용 가능|제공해요\./);
  });

  it('keeps the invite state unknown and the token in session storage after a hash link', () => {
    window.history.replaceState(null, '', '/invite#t=hash-token-9');
    const spy = vi.spyOn(window.history, 'replaceState');
    renderAt('/invite');
    expect(spy).toHaveBeenCalledWith(null, '', '/invite');
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBe('hash-token-9');
    expect(screen.queryByText('링크를 쓸 수 없습니다.')).toBeNull();
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    spy.mockRestore();
  });

  it('shows the blocked guidance when the hash token cannot be stored', () => {
    window.history.replaceState(null, '', '/invite#t=r03-token');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    renderAt('/invite');
    spy.mockRestore();
    expect(screen.getByText('이 링크는 이 탭에서 열 수 없어요.')).toBeVisible();
    expect(screen.getByText('새 탭에서 다시 열어 주세요.')).toBeVisible();
  });

  it('re-reads the stored token after a refresh instead of marking the link invalid', () => {
    window.sessionStorage.setItem('omai.beta.inviteToken', 'stored-token-7');
    renderAt('/invite');
    expect(screen.queryByText('링크를 쓸 수 없습니다.')).toBeNull();
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBe('stored-token-7');
  });

  it('keeps consent and disconnect actions disabled with server-preparing guidance', () => {
    const { unmount } = renderAt('/oauth/consent');
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/아직 연결 준비 중이에요/)).toBeVisible();
    unmount();
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeEnabled();
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('lists client support statuses exactly as the Beta contract states them', () => {
    renderAt('/connect');
    const table = screen.getAllByRole('table')[0];
    expect(
      within(table).getByRole('row', { name: /Claude 웹 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(within(table).getByRole('row', { name: /Claude Code 준비 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /Codex 준비 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /ChatGPT 웹 준비 중/ })).toBeVisible();
    expect(within(table).getAllByText(/문서상 가능/)).toHaveLength(1);
    expect(screen.getByText(/서버 주소를 직접 등록해도 지금은 연결되지/)).toBeVisible();
    expect(screen.getByText(/Your own OAuth client/)).toBeVisible();
    expect(screen.getAllByText(/잠시 뒤 다시 시도해 주세요/)[0]).toBeVisible();
    expect(document.body.textContent).not.toMatch(/2분|깨어나|고급 설정/);
    expect(screen.getByText('준비 중', { selector: 'code' })).toBeVisible();
    expect(screen.getByRole('button', { name: '주소 복사 · 준비 중' })).toBeDisabled();
    expect(screen.getByRole('link', { name: '동의 안내 보기' })).toHaveAttribute(
      'href',
      '/oauth/consent',
    );
    expect(screen.getByText(/Dev AI 도구를 Claude에서 연결해요/)).toBeVisible();
  });

  it('uses the same three connection steps as the guide and no old tool count', () => {
    const { container } = renderAt('/connect');
    const steps = Array.from(
      container.querySelectorAll('section[aria-labelledby="onboard-title"] ol > li'),
    ).map((li) => li.textContent ?? '');
    expect(steps).toHaveLength(3);
    expect(steps[0]).toMatch(/^서버 등록:/);
    expect(steps[1]).toMatch(/^권한 허용: 허용 범위를 확인하고 허용해요\./);
    expect(steps[2]).toMatch(/^첫 호출 확인:/);
    expect(container.textContent).not.toMatch(/문서 찾기|연결 해제: 더 이상/);
  });

  it('separates removing the connection in Claude from revoking Dev AI permission', () => {
    const { container } = renderAt('/connect');
    const section = container.querySelector<HTMLElement>('section#disconnect');
    expect(section).not.toBeNull();
    const terms = Array.from(section!.querySelectorAll('dt')).map((dt) => dt.textContent);
    expect(terms).toEqual(['Claude에서 제거', 'Dev AI 권한 폐기']);
    expect(section!.textContent).toMatch(/아래 버튼으로 시작해요/);
    expect(section!.textContent).not.toMatch(/문서 찾기/);
  });

  it('labels connection states as guidance, not as a live connection', () => {
    renderAt('/connect');
    expect(screen.getByText('예시 설명이에요. 실제 계정 상태가 아니에요.')).toBeVisible();
    expect(screen.queryByText(/연결됨/)).toBeNull();
  });

  it('opens the in-product guide and never an external repository link', () => {
    renderAt('/');
    const guide = screen.getAllByRole('link', { name: /사용 가이드/ })[0];
    expect(guide).toHaveAttribute('href', '/guide');
    expect(document.body.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
  });
});
