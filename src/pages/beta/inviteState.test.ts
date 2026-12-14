import {
  clearInviteToken,
  isAcceptReady,
  parseInviteHash,
  readInviteToken,
  resolveInviteState,
  settleInviteResponse,
  storeInviteToken,
} from '@/pages/beta/inviteState';

describe('invite token state', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('reads the token only from the #t= hash parameter', () => {
    expect(parseInviteHash('#t=abc-123')).toBe('abc-123');
    expect(parseInviteHash('t=abc')).toBe('abc');
    expect(parseInviteHash('#x=1')).toBeNull();
    expect(parseInviteHash('#t=')).toBeNull();
    expect(parseInviteHash('')).toBeNull();
  });

  it('treats a missing token as invalid and an unchecked token as unknown', () => {
    expect(resolveInviteState(false)).toBe('invalid');
    expect(resolveInviteState(true)).toBeNull();
    expect(resolveInviteState(null)).toBeNull();
  });

  it('enables the valid copy and the accept button under the same condition only', () => {
    expect(isAcceptReady('valid', true)).toBe(true);
    expect(isAcceptReady('valid', false)).toBe(false);
    expect(isAcceptReady(null, true)).toBe(false);
    expect(isAcceptReady('invalid', true)).toBe(false);
  });

  it('stores, reads, and clears the token in session storage', () => {
    storeInviteToken('tok-1');
    expect(readInviteToken()).toBe('tok-1');
    clearInviteToken();
    expect(readInviteToken()).toBeNull();
  });

  it.each(['accepted', 'invalid', 'expired'] as const)(
    'deletes the token right after a %s response',
    (outcome) => {
      storeInviteToken('tok-2');
      settleInviteResponse(outcome);
      expect(readInviteToken()).toBeNull();
    },
  );
});
