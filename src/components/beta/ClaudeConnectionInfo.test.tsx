import { fireEvent, render, screen } from '@testing-library/react';

import { ClaudeConnectionInfo } from '@/components/beta/ClaudeConnectionInfo';
import { resolveMcpConnectionInfo } from '@/lib/beta-api/connection-info';

const URL_VALUE = 'https://mcp.example.test/mcp';

describe('Claude connection info', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is available only when both the server URL and the client ID exist', () => {
    expect(resolveMcpConnectionInfo(URL_VALUE, 'client-1')).toEqual({
      serverUrl: URL_VALUE,
      clientId: 'client-1',
    });
    expect(resolveMcpConnectionInfo(null, 'client-1')).toBeNull();
    expect(resolveMcpConnectionInfo(URL_VALUE, null)).toBeNull();
    expect(resolveMcpConnectionInfo(URL_VALUE, '')).toBeNull();
  });

  it('shows the preparing notice and no enabled copy button without info', () => {
    render(<ClaudeConnectionInfo info={null} />);
    expect(screen.getByText(/연결 정보를 준비하고 있어요/)).toBeVisible();
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });

  it('copies each value and reports a copy failure honestly', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<ClaudeConnectionInfo info={{ serverUrl: URL_VALUE, clientId: 'client-1' }} />);
    fireEvent.click(screen.getByRole('button', { name: '서버 주소 복사' }));
    expect(await screen.findByText('서버 주소 복사를 마쳤어요.')).toBeVisible();
    // 줄바꿈 자리를 넣어도 보이는 글자와 복사되는 값은 정확히 그대로다.
    const shown = document.querySelector('code')!;
    expect(shown.querySelectorAll('wbr')).toHaveLength(2);
    expect(shown.textContent).toBe(URL_VALUE);
    // 버튼 글자는 눈으로만 바뀐다. 이름은 그대로라 알림은 한 번이다.
    expect(screen.getByRole('button', { name: '서버 주소 복사' })).toHaveTextContent('복사됨');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(writeText).toHaveBeenLastCalledWith(URL_VALUE);
    fireEvent.click(screen.getByRole('button', { name: '클라이언트 ID 복사' }));
    expect(await screen.findByText(/클라이언트 ID 복사가 안 됐어요/)).toBeVisible();
    expect(writeText).toHaveBeenLastCalledWith('client-1');
    for (const button of screen.getAllByRole('button')) expect(button).toHaveTextContent(/^복사$/);
  });

  it('keeps keyboard focus on the copy button and announces the result in one status region', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<ClaudeConnectionInfo info={{ serverUrl: URL_VALUE, clientId: 'client-1' }} />);
    const button = screen.getByRole('button', { name: '클라이언트 ID 복사' });
    // 키보드로 닿을 수 있어야 하고(비활성·tabindex -1 아님), 초점이 보여야 한다.
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('tabindex', '-1');
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(await screen.findByText('클라이언트 ID 복사를 마쳤어요.')).toBeVisible();
    // 누른 뒤 같은 버튼 노드가 남아 있어야 초점이 버튼에 머문다(다시 그려지면 초점이 body로 떨어진다).
    expect(screen.getByRole('button', { name: '클라이언트 ID 복사' })).toBe(button);
    expect(document.activeElement).toBe(button);
    // 결과 문장은 role="status"(aria-live polite) 한 곳에만 있다.
    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toHaveTextContent('클라이언트 ID 복사를 마쳤어요.');
  });
});
