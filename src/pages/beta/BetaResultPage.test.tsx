import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaResultPage, INVITE_CONFIRM_MAIL_NOTICE } from '@/pages/beta/BetaResultPage';

function renderResult(view?: 'received' | 'retry' | 'unavailable') {
  return render(
    <MemoryRouter>
      <BetaResultPage view={view} />
    </MemoryRouter>,
  );
}

// 초대 확인 메일 안내는 접수된 신청의 결과 화면에서만 보인다.
describe('apply result: invite confirmation mail notice', () => {
  it('shows the AWS confirmation mail and the 24-hour link validity after a received apply', () => {
    renderResult('received');
    expect(screen.getByText(INVITE_CONFIRM_MAIL_NOTICE)).toBeVisible();
    expect(screen.getByText(INVITE_CONFIRM_MAIL_NOTICE)).toHaveTextContent(
      '먼저 AWS(Amazon SES)에서 영문 확인 메일이 와요',
    );
    expect(screen.getByText(INVITE_CONFIRM_MAIL_NOTICE)).toHaveTextContent(
      '24시간 안에 메일 속 링크를 눌러 주세요',
    );
  });

  it.each(['retry', 'unavailable'] as const)('does not show it when the view is %s', (view) => {
    renderResult(view);
    expect(screen.queryByText(INVITE_CONFIRM_MAIL_NOTICE)).toBeNull();
  });

  it('does not imply that every applicant gets an automatic invite', () => {
    const { container } = renderResult('received');
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/자동(으로)? ?초대|자동 발송|모든 신청자|전원에게/);
    expect(INVITE_CONFIRM_MAIL_NOTICE).not.toMatch(/자동|모든 신청자|전원/);
  });

  it('uses the default unavailable view on the live route, so the notice is not shown there', () => {
    render(
      <MemoryRouter>
        <BetaResultPage />
      </MemoryRouter>,
    );
    expect(screen.queryByText(INVITE_CONFIRM_MAIL_NOTICE)).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      '신청 결과를 이 화면에서 확인할 수 없어요',
    );
  });
});
