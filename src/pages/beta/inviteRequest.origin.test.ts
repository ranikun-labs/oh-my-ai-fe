import {
  allowedInviteUrl,
  buildInviteConfirmRequest,
  type InviteDestinations,
} from '@/pages/beta/inviteRequest';
import { storeInviteToken } from '@/pages/beta/inviteState';

// 빌더가 쓰는 Origin 상수가 미승인 https 값이면 요청을 만들지 않아야 한다(M-02 통합, 플래그와 무관).
vi.mock('@/constants/beta-api', () => ({
  BETA_API_ORIGIN: 'https://api.other.example',
  BETA_API_ENDPOINTS: {
    inviteCheckPath: '/beta/invite',
    inviteAcceptPath: '/beta/invite/accept',
  },
}));

const UNAPPROVED: InviteDestinations = {
  origin: 'https://api.other.example',
  paths: { confirm: '/beta/invite', accept: '/beta/invite/accept' },
};

describe('M-02 unified origin policy in the invite builder', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a well-formed https origin that is not the approved policy value', () => {
    expect(allowedInviteUrl('confirm', UNAPPROVED, UNAPPROVED)).toBeNull();
  });

  it('builds no confirm request when the builder origin is unapproved, and sends nothing', () => {
    storeInviteToken('origin-gate-token');
    expect(buildInviteConfirmRequest('origin-gate-token')).toBeNull();
  });
});
