import { render, screen, within } from '@testing-library/react';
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

  it('shows the beta form with three fields and the submit button disabled', () => {
    renderAt('/beta');
    expect(screen.getByRole('heading', { name: '무료 베타 신청' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('신청 접수 준비 중');
    expect(screen.getByLabelText('이메일')).toBeDisabled();
    expect(screen.getByLabelText('이름')).toBeDisabled();
    expect(screen.getByLabelText('사용 목적')).toBeDisabled();
    expect(screen.getByRole('button', { name: '신청 준비 중' })).toBeDisabled();
  });

  it('never shows the received message while the apply API is not live', () => {
    renderAt('/beta/result');
    expect(screen.getByRole('heading', { name: '신청 결과' })).toBeVisible();
    expect(screen.queryByText('접수되었습니다')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('접수 여부를 표시할 수 없어요');
    expect(screen.queryByText(/잠시 후 다시 시도/)).toBeNull();
    expect(screen.getByText(/운영자가 직접 검토/)).toBeVisible();
    expect(screen.getByText(/72시간/)).toBeVisible();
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
    expect(screen.getByRole('heading', { name: 'Remote MCP 연결' })).toBeVisible();
    expect(document.getElementById('availability')).not.toBeNull();
    expect(screen.getByRole('row', { name: /Local Harness 사용 가능/ })).toBeVisible();
    expect(screen.getByText(/실시간 상태가 아니에요/)).toBeVisible();
  });

  it('redirects the old /oauth/disconnect address to the disconnect section of /connect', () => {
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('heading', { name: 'Remote MCP 연결' })).toBeVisible();
    expect(document.getElementById('disconnect')).not.toBeNull();
    expect(screen.getByRole('button', { name: '연결 해제 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('shows the three block statuses and keeps 향후 방향 items free of availability labels', () => {
    renderAt('/');
    const easy = screen.getByRole('article', { name: 'EASY START' });
    expect(within(easy).getByText('향후 방향')).toBeVisible();
    expect(easy.textContent).not.toMatch(/사용 가능|현재 제공/);
    const direction = screen.getByRole('region', { name: '제품 방향' });
    expect(within(direction).getByText('향후 방향')).toBeVisible();
    expect(direction.textContent).not.toMatch(/사용 가능|현재 제공/);
    expect(
      screen.getAllByText('Beta 목표·검증 중', { selector: '.beta-status' }).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('현재 제공', { selector: '.beta-status' }).length).toBeGreaterThan(
      0,
    );
  });

  it('describes Remote MCP in future or preparing wording, not present tense', () => {
    renderAt('/');
    const remote = screen.getByRole('article', { name: 'Remote MCP' });
    expect(remote.textContent).toMatch(/연결 준비 중|예정/);
    expect(remote.textContent).not.toMatch(/연결돼요|사용할 수 있어요|제공해요\./);
  });

  it('shows the four-way support badges on the landing without naming the MCP tool', () => {
    renderAt('/');
    expect(screen.getByText('일부 지원')).toBeVisible();
    expect(screen.getByText('향후 예정')).toBeVisible();
    expect(screen.getAllByText('공개 Local Harness에서 지원').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Beta(V0.1)에서 제공 예정').length).toBeGreaterThan(0);
    expect(screen.queryByText(/knowledge_resolve/)).toBeNull();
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
    expect(screen.getByText(/서버가 준비 중이에요/)).toBeVisible();
    unmount();
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('button', { name: '연결 해제 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('lists client support statuses exactly as the Beta contract states them', () => {
    renderAt('/connect');
    const table = screen.getAllByRole('table')[0];
    expect(
      within(table).getByRole('row', { name: /Claude 웹 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(
      within(table).getByRole('row', { name: /Claude Code 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(within(table).getByRole('row', { name: /Codex 확인 안 됨/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /ChatGPT 웹 차단/ })).toBeVisible();
    expect(screen.getAllByText(/약 2분/)[0]).toBeVisible();
    expect(screen.getByText('준비 중', { selector: 'code' })).toBeVisible();
    expect(screen.getByRole('button', { name: '주소 복사 · 준비 중' })).toBeDisabled();
    expect(screen.getByRole('link', { name: '동의 안내 보기' })).toHaveAttribute(
      'href',
      '/oauth/consent',
    );
    expect(screen.getByRole('link', { name: '연결 해제 방법 보기' })).toHaveAttribute(
      'href',
      '/connect#disconnect',
    );
    expect(screen.getByText(/문서 찾기 도구 1개를 연결해요/)).toBeVisible();
  });

  it('labels connection states as guidance, not as a live connection', () => {
    renderAt('/connect');
    expect(screen.getByText('예시 설명이에요. 실제 계정 상태가 아니에요.')).toBeVisible();
    expect(screen.queryByText(/연결됨/)).toBeNull();
  });

  it('opens Local Harness docs in a new tab with noopener', () => {
    renderAt('/');
    const docs = screen.getAllByRole('link', { name: /Local Harness 시작하기/ })[0];
    expect(docs).toHaveAttribute('href', 'https://github.com/ranikun-labs/oh-my-ai#readme');
    expect(docs).toHaveAttribute('target', '_blank');
    expect(docs).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
