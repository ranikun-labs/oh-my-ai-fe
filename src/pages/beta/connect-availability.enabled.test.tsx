// 무료 베타 신청 기능을 켠 상태(D-N02)에서 연결 화면의 상태 안내을 검사한다.
// BETA_APPLICATION_AVAILABILITY는 모듈 로드 때 BETA_PUBLIC_API_ENABLED를 읽으므로, 그 원천 상수를 켠 값으로 바꿔 검사한다.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ConnectPage } from '@/pages/beta/ConnectPage';

vi.mock('@/constants/beta-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/beta-api')>();
  return { ...actual, BETA_PUBLIC_API_ENABLED: true };
});

const show = () =>
  render(
    <MemoryRouter>
      <ConnectPage />
    </MemoryRouter>,
  ).container;

describe('connect availability with the apply feature ON (D-N02)', () => {
  it('says applications are open', () => {
    const section = show().querySelector('#availability')!;
    expect(section).toHaveTextContent('무료 베타 신청은 지금 받고 있어요.');
    // 접수가 열리지 않았다는 OFF 설명은 남지 않아야 한다.
    expect(section.textContent).not.toContain('접수가 아직 열리지 않아서');
  });

  it('keeps the other states unchanged (login preparing, MCP unconfirmed)', () => {
    const container = show();
    expect(screen.getByText('가입과 로그인은 준비 중이에요.')).toBeVisible();
    expect(screen.getByText('Claude 연결은 준비 중이에요.')).toBeVisible();
    expect(container.querySelector('#availability')).toHaveTextContent('아직 검증하지 않았어요.');
    expect(screen.getByRole('row', { name: /^Claude 웹 문서상 가능 · 미검증/ })).toBeVisible();
  });
});
