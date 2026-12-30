import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { InviteAlreadyAcceptedNotice } from '@/components/beta/InviteAlreadyAcceptedNotice';

// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/service-open.test.tsx에 있다.
vi.mock('@/constants/service-open', () => ({ SERVICE_OPEN: true }));

describe('already accepted notice', () => {
  it('says it may already be accepted with a disabled login while login is preparing', () => {
    render(
      <MemoryRouter>
        <InviteAlreadyAcceptedNotice />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('이미 수락됐을 수 있습니다.');
    expect(screen.getByRole('button', { name: '로그인 · 준비 중' })).toBeDisabled();
    expect(screen.getByText('로그인이 안 되면 문의해 주세요.')).toBeVisible();
    expect(screen.getByRole('link', { name: '가입 화면으로 이동' })).toHaveAttribute(
      'href',
      '/beta/signup',
    );
  });

  it('does not reveal whether an account exists', () => {
    const { container } = render(
      <MemoryRouter>
        <InviteAlreadyAcceptedNotice />
      </MemoryRouter>,
    );
    expect(container.textContent ?? '').not.toMatch(/계정이 (있|없)|가입(된|한) 계정|가입되지/);
  });
});
