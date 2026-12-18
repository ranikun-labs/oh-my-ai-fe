// 무료 베타 신청 기능을 켠 상태(D-N02)에서 연결 가용성 표의 상태와 설명을 검사한다.
// DEV_AI_AVAILABILITY_ROWS는 모듈 로드 때 BETA_PUBLIC_API_ENABLED를 읽으므로, 그 원천 상수를 켠 값으로 바꿔 검사한다.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ConnectPage } from '@/pages/beta/ConnectPage';

vi.mock('@/constants/beta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/beta-api')>();
  return { ...actual, BETA_PUBLIC_API_ENABLED: true };
});

// 연결 페이지에는 표가 여러 개라, 가용성 행(무료 베타 신청)을 가진 표를 고른다.
function findAvailabilityTable(): HTMLElement {
  const table = screen
    .getAllByRole('table')
    .find((candidate) => within(candidate).queryByRole('row', { name: /무료 베타 신청/ }));
  if (!table) throw new Error('availability table not found');
  return table;
}

describe('connect availability table with the apply feature ON (D-N02)', () => {
  it('shows the apply row as 사용 가능 with the open-for-applications note', () => {
    render(
      <MemoryRouter>
        <ConnectPage />
      </MemoryRouter>,
    );
    const table = findAvailabilityTable();
    const row = within(table).getByRole('row', { name: /무료 베타 신청/ });
    expect(within(row).getByRole('rowheader')).toHaveTextContent('무료 베타 신청');
    expect(within(row).getByText('사용 가능')).toHaveAttribute('data-tone', 'success');
    expect(within(row).getByText('지금 신청을 받고 있어요.')).toBeVisible();
    // 접수가 열리지 않았다는 OFF 설명은 남지 않아야 한다.
    expect(table.textContent ?? '').not.toContain('접수가 아직 열리지 않아서');
  });

  it('keeps the other rows unchanged (login preparing, MCP unconfirmed)', () => {
    render(
      <MemoryRouter>
        <ConnectPage />
      </MemoryRouter>,
    );
    const table = findAvailabilityTable();
    const login = within(table).getByRole('row', { name: /가입·로그인/ });
    expect(within(login).getByText('준비 중')).toHaveAttribute('data-tone', 'info');
    expect(within(login).getByText('로그인 연결이 아직 준비되지 않았어요.')).toBeVisible();
    const mcp = within(table).getByRole('row', { name: /Remote MCP 서버/ });
    expect(within(mcp).getByText('확인 안 됨')).toHaveAttribute('data-tone', 'neutral');
  });
});
