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
  it('shows login as disabled with a preparing label and no fake sign-in', () => {
    renderAt('/');
    const login = screen.getByRole('button', { name: /로그인/ });
    expect(login).toBeDisabled();
    expect(within(login).getByText('준비 중')).toBeVisible();
    expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
  });

  it('shows the beta form with every field and the submit button disabled', () => {
    renderAt('/beta');
    expect(screen.getByRole('heading', { name: '무료 베타 신청' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('신청 접수 준비 중');
    expect(screen.getByLabelText('이메일')).toBeDisabled();
    expect(screen.getByLabelText('사용 목적')).toBeDisabled();
    expect(screen.getByRole('button', { name: '신청 API 준비 중' })).toBeDisabled();
  });

  it('explains the review and 72-hour single-use invite on the result screen', () => {
    renderAt('/beta/result');
    expect(screen.getByRole('heading', { name: '신청은 이렇게 처리돼요' })).toBeVisible();
    expect(screen.getByText(/운영자가 직접 검토/)).toBeVisible();
    expect(screen.getByText(/72시간/)).toBeVisible();
    expect(screen.getByText(/1회/)).toBeVisible();
  });

  it('keeps invite acceptance disabled and explains the single POST', () => {
    renderAt('/invite/sample-token');
    expect(screen.getByRole('heading', { name: '초대 링크 확인' })).toBeVisible();
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/확인과 분리된 별도 요청 1회/)).toBeVisible();
    expect(screen.getByText('만료됨', { exact: false })).toBeVisible();
    expect(screen.getByText('이미 사용됨', { exact: false })).toBeVisible();
    expect(screen.getByText('유효하지 않음', { exact: false })).toBeVisible();
  });

  it('does not echo the invite token into the page', () => {
    renderAt('/invite/secret-token-value');
    expect(screen.queryByText(/secret-token-value/)).toBeNull();
  });

  it('shows login as preparing when no Shared Identity URL is configured', () => {
    renderAt('/login');
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /Shared Identity로 계속/ })).toBeNull();
  });

  it('lists dev AI availability as guidance, not a live status', () => {
    renderAt('/status');
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByRole('row', { name: /Local Harness 사용 가능/ })).toBeVisible();
    expect(screen.getByText(/실시간 상태가 아니에요/)).toBeVisible();
  });

  it('keeps OAuth consent and disconnect actions disabled with 503 guidance', () => {
    const { unmount } = renderAt('/oauth/consent');
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/503/)).toBeVisible();
    unmount();
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('button', { name: '연결 해제 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/401/)).toBeVisible();
  });

  it('lists client support statuses exactly as the Beta contract states them', () => {
    renderAt('/connect');
    const table = screen.getByRole('table');
    expect(
      within(table).getByRole('row', { name: /Claude 웹 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(
      within(table).getByRole('row', { name: /Claude Code 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(within(table).getByRole('row', { name: /Codex 확인 안 됨/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /ChatGPT 웹 차단/ })).toBeVisible();
    expect(screen.getAllByText(/약 2분/)[0]).toBeVisible();
    expect(screen.getByText(/knowledge_resolve/)).toBeVisible();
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
