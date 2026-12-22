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
    expect(writeText).toHaveBeenLastCalledWith(URL_VALUE);
    fireEvent.click(screen.getByRole('button', { name: '클라이언트 ID 복사' }));
    expect(await screen.findByText(/클라이언트 ID 복사가 안 됐어요/)).toBeVisible();
    expect(writeText).toHaveBeenLastCalledWith('client-1');
  });
});
