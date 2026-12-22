// 연결 정보가 채워진 빌드에서 연결 화면의 상태 문구가 서로 어긋나지 않는지 검사한다.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ConnectPage } from '@/pages/beta/ConnectPage';

vi.mock('@/lib/beta-api/connection-info', () => ({
  MCP_CONNECTION_INFO: { serverUrl: 'https://mcp.example.test/mcp', clientId: 'client-1' },
}));

describe('connect page with connection info', () => {
  it('has no approval condition or not-yet-open copy, and stays unverified', () => {
    const { container } = render(
      <MemoryRouter>
        <ConnectPage />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('연결 정보 공개 · 연결은 확인 중');
    expect(text).not.toMatch(/운영자 승인|운영자가 승인|승인된 계정|승인 대기/);
    expect(screen.getByRole('button', { name: '클라이언트 ID 복사' })).toBeEnabled();
    expect(text).not.toMatch(/V0\.1 출시 예정|로그인 연결이 열린 뒤 가능해요/);
    expect(text).toContain('아직 검증하지 않았어요');
    expect(text).not.toMatch(/출시했|출시됐|검증 완료/);
  });
});
