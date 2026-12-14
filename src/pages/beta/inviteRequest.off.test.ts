import { buildInviteAcceptRequest, buildInviteConfirmRequest } from '@/pages/beta/inviteRequest';
import { storeInviteToken } from '@/pages/beta/inviteState';

// 승인 상수가 아직 비어 있는 실제 설정(플래그 OFF)에서는 어떤 요청도 만들어지지 않아야 한다.
describe('flag OFF: no invite request builds while the approved destinations are unset', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('builds neither confirm nor accept', () => {
    storeInviteToken('off-token');
    expect(buildInviteConfirmRequest('off-token')).toBeNull();
    expect(buildInviteAcceptRequest('off-token')).toBeNull();
  });
});
