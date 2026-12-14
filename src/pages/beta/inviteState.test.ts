import {
  applyInviteSettlement,
  canSendInviteToken,
  clearInviteToken,
  decideInviteSettlement,
  isAcceptReady,
  parseInviteHash,
  readInviteToken,
  resolveInviteState,
  storeInviteToken,
  type InviteResponse,
} from '@/pages/beta/inviteState';
import { buildInviteAcceptRequest } from '@/pages/beta/inviteRequest';
import { INVITE_TOKEN_TRANSPORT } from '@/constants/beta-api';

describe('invite token state', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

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

  it('stores, reads, and clears the token in session storage only', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    storeInviteToken('tok-1');
    expect(readInviteToken()).toBe('tok-1');
    expect(setItem.mock.instances.every((store) => store === window.sessionStorage)).toBe(true);
    expect(window.localStorage.length).toBe(0);
    expect(document.cookie).toBe('');
    setItem.mockRestore();
    clearInviteToken();
    expect(readInviteToken()).toBeNull();
  });

  it('sends the token through the request body and keeps the storage per tab', () => {
    expect(INVITE_TOKEN_TRANSPORT).toBe('body');
    storeInviteToken('tok-tab');
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBe('tok-tab');
  });
});

describe('invite response settlement (FE 계약 v1)', () => {
  beforeEach(() => window.sessionStorage.clear());

  const CASES: Array<[string, InviteResponse, 1 | 2, 'delete' | 'keep', string]> = [
    [
      'confirm valid:false (invalid) on the first try',
      { kind: 'confirm_invalid' },
      1,
      'delete',
      'invalid',
    ],
    ['accept success', { kind: 'accepted' }, 1, 'delete', 'accepted'],
    ['accept 400', { kind: 'client_error', status: 400 }, 1, 'delete', 'invalid'],
    ['accept 403', { kind: 'client_error', status: 403 }, 1, 'delete', 'invalid'],
    ['accept 404', { kind: 'client_error', status: 404 }, 1, 'delete', 'invalid'],
    ['accept 422', { kind: 'client_error', status: 422 }, 1, 'delete', 'invalid'],
    ['network error', { kind: 'retryable', reason: 'network' }, 1, 'keep', 'retry'],
    ['5xx', { kind: 'retryable', reason: 'server' }, 1, 'keep', 'retry'],
    ['no response', { kind: 'retryable', reason: 'no_response' }, 1, 'keep', 'retry'],
    ['confirm valid:true', { kind: 'confirm_valid' }, 1, 'keep', 'valid'],
  ];

  it.each(CASES)('%s', (_label, response, attempt, action, view) => {
    const decided = decideInviteSettlement(response, attempt);
    expect(decided.action).toBe(action);
    expect(decided.view).toBe(view);
  });

  it('allows exactly one retry after a retryable failure', () => {
    expect(decideInviteSettlement({ kind: 'retryable', reason: 'network' }, 1).canRetry).toBe(true);
    expect(decideInviteSettlement({ kind: 'retryable', reason: 'network' }, 2).canRetry).toBe(
      false,
    );
  });

  it.each([
    ['network error', { kind: 'retryable', reason: 'network' }, 'keep', 'retry_exhausted'],
    ['5xx', { kind: 'retryable', reason: 'server' }, 'keep', 'retry_exhausted'],
    ['no response', { kind: 'retryable', reason: 'no_response' }, 'keep', 'retry_exhausted'],
  ] as const)(
    'after a retry, %s keeps the token and shows only the single retry message',
    (_label, response, action, view) => {
      storeInviteToken('tok-retry');
      const result = applyInviteSettlement(response, 2);
      expect(result.action).toBe(action);
      expect(result.view).toBe(view);
      expect(readInviteToken()).toBe('tok-retry');
    },
  );

  it('after a retry, an invalid answer says it may already be accepted and clears the token', () => {
    storeInviteToken('tok-used');
    const result = applyInviteSettlement({ kind: 'confirm_invalid' }, 2);
    expect(result.view).toBe('already_accepted');
    expect(result.action).toBe('delete');
    expect(readInviteToken()).toBeNull();
    expect(canSendInviteToken()).toBe(false);
  });

  it.each([
    ['confirm invalid', { kind: 'confirm_invalid' }],
    ['accepted', { kind: 'accepted' }],
    ['accept 4xx', { kind: 'client_error', status: 403 }],
  ] as const)('deletes the token immediately on %s', (_label, response) => {
    storeInviteToken('tok-del');
    applyInviteSettlement(response, 1);
    expect(readInviteToken()).toBeNull();
  });

  it('keeps the token on a retryable failure', () => {
    storeInviteToken('tok-keep');
    applyInviteSettlement({ kind: 'retryable', reason: 'server' }, 1);
    expect(readInviteToken()).toBe('tok-keep');
    expect(canSendInviteToken()).toBe(true);
  });
});

describe('invite token reuse guard and request builder', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('never sends a token again once it has been settled', () => {
    storeInviteToken('tok-once');
    expect(canSendInviteToken()).toBe(true);
    applyInviteSettlement({ kind: 'accepted' }, 1);
    expect(canSendInviteToken()).toBe(false);
    storeInviteToken('tok-once');
    expect(canSendInviteToken()).toBe(true);
  });

  it('does not build a request while the accept path is not wired', () => {
    storeInviteToken('tok-nopath');
    expect(buildInviteAcceptRequest('tok-nopath', null)).toBeNull();
  });

  it('builds a body-transported request whose URL never contains the token', () => {
    storeInviteToken('secret-token-42');
    const request = buildInviteAcceptRequest('secret-token-42', '/api/beta/invite/accept');
    expect(request).not.toBeNull();
    expect(request?.url).not.toContain('secret-token-42');
    expect(request?.url).toBe('/api/beta/invite/accept');
    expect(request?.body).toContain('secret-token-42');
    expect(request?.method).toBe('POST');
  });

  it('refuses a request when the token is settled, mismatched, or inside the path', () => {
    storeInviteToken('tok-a');
    expect(buildInviteAcceptRequest('tok-b', '/api/x')).toBeNull();
    expect(buildInviteAcceptRequest('tok-a', '/api/tok-a/accept')).toBeNull();
    applyInviteSettlement({ kind: 'accepted' }, 1);
    expect(buildInviteAcceptRequest('tok-a', '/api/x')).toBeNull();
  });
});
