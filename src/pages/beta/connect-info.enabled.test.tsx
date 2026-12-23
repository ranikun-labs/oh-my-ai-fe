// 연결 정보가 채워진 빌드에서 연결 화면의 상태 문구가 서로 어긋나지 않는지 검사한다.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ConnectPage } from '@/pages/beta/ConnectPage';

vi.mock('@/lib/beta-api/connection-info', () => ({
  MCP_CONNECTION_INFO: { serverUrl: 'https://mcp.example.test/mcp', clientId: 'client-1' },
}));

describe('connect page with connection info', () => {
  it('says only Claude web can be used, and keeps every untested AI as preparing', () => {
    const { container } = render(
      <MemoryRouter>
        <ConnectPage />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('Claude 웹 연결 사용 가능');
    expect(text).not.toMatch(/운영자 승인|운영자가 승인|승인된 계정|승인 대기/);
    expect(screen.getByRole('button', { name: '클라이언트 ID 복사' })).toBeEnabled();
    expect(text).not.toMatch(/V0\.1 출시 예정|로그인 연결이 열린 뒤 가능해요/);
    expect(text).not.toMatch(/검증하지 않았어요|미검증|확인 안 됨|확인 중|확인하는 단계/);
    expect(screen.getByRole('row', { name: /^Claude 웹 사용 가능/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /^Claude 연결 사용 가능/ })).toBeVisible();
    for (const client of ['Claude Code', 'Codex', 'ChatGPT 웹']) {
      expect(screen.getByRole('row', { name: `${client} 준비 중` })).toBeVisible();
    }
    expect(text).toContain('Claude Code·Codex·ChatGPT는 준비 중이에요.');
    expect(text).not.toMatch(/출시했|출시됐|검증 완료/);
  });
});
