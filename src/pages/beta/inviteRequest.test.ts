import { applyInviteSettlement, storeInviteToken } from '@/pages/beta/inviteState';
import { buildInviteAcceptRequest, buildInviteConfirmRequest } from '@/pages/beta/inviteRequest';

describe('invite confirm and accept requests', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('sends the confirm check as a POST body with the token and never in the URL', () => {
    storeInviteToken('confirm-token-1');
    const request = buildInviteConfirmRequest('confirm-token-1', '/api/beta/invite/check');
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('/api/beta/invite/check');
    expect(request?.url).not.toContain('confirm-token-1');
    expect(request?.body).toBe(JSON.stringify({ token: 'confirm-token-1' }));
  });

  it('does not build a confirm request while the check path is not wired', () => {
    storeInviteToken('confirm-token-2');
    expect(buildInviteConfirmRequest('confirm-token-2', null)).toBeNull();
  });

  it('refuses a confirm request for a settled token', () => {
    storeInviteToken('confirm-token-3');
    applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    expect(buildInviteConfirmRequest('confirm-token-3', '/api/beta/invite/check')).toBeNull();
  });

  it('refuses requests whose path would carry the token in its query or segments', () => {
    storeInviteToken('confirm-token-4');
    expect(buildInviteConfirmRequest('confirm-token-4', '/api/check?t=confirm-token-4')).toBeNull();
    expect(buildInviteAcceptRequest('confirm-token-4', '/api/confirm-token-4/accept')).toBeNull();
  });

  it('sends accept as a POST body and keeps the token out of the URL', () => {
    storeInviteToken('accept-token-5');
    const request = buildInviteAcceptRequest('accept-token-5', '/api/beta/invite/accept');
    expect(request?.url).not.toContain('accept-token-5');
    expect(request?.body).toContain('accept-token-5');
  });
});
