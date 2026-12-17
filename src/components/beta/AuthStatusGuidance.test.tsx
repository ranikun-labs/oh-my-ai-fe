import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';

// 승인 대기 상태 문구는 운영자 승인 전제를 말하지 않는다(Open Beta, D3). 자격 확인 대기로만 안내한다.
describe('approval_pending guidance copy (Open Beta)', () => {
  it('shows the qualification check wait and a retry next step', () => {
    const { container } = render(<AuthStatusGuidance kind="approval_pending" />);
    const text = container.textContent ?? '';
    expect(text).toContain('자격을 확인하고 있어요');
    expect(text).toContain('자격 확인 대기');
    expect(text).toContain('잠시 뒤 다시 시도해 주세요.');
  });

  it('does not show the old approval-wait or invite-mail promise', () => {
    const { container } = render(<AuthStatusGuidance kind="approval_pending" />);
    const text = container.textContent ?? '';
    expect(text).not.toContain('운영자 승인 대기');
    expect(text).not.toContain('초대 메일');
    expect(text).not.toContain('신청을 검토하고 있어요');
  });
});
