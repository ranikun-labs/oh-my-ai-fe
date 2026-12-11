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

  it('does not submit a fake beta application and says the form is preparing', () => {
    renderAt('/beta');
    expect(screen.getByRole('heading', { name: '무료 베타 신청' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('신청 접수 준비 중');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /신청하기|제출/ })).toBeNull();
  });

  it('lists client support statuses exactly as the Beta contract states them', () => {
    renderAt('/connect');
    const table = screen.getByRole('table');
    expect(within(table).getByRole('row', { name: /Claude 웹 확인 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /Claude Code 확인 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /Codex 확인 필요/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /ChatGPT 웹 지원 안 함/ })).toBeVisible();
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
