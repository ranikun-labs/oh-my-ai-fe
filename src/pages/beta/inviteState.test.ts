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
  consumeInviteRequestBudget,
  MAX_INVITE_RECORDS,
  recordInviteOutcome,
  type InviteResponse,
} from '@/pages/beta/inviteState';
import { buildInviteAcceptRequest, buildInviteConfirmRequest } from '@/pages/beta/inviteRequest';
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

describe('invite token reuse guard', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('never sends a token again once it has been settled', () => {
    storeInviteToken('tok-once');
    expect(canSendInviteToken()).toBe(true);
    applyInviteSettlement({ kind: 'accepted' }, 1);
    expect(canSendInviteToken()).toBe(false);
    expect(storeInviteToken('tok-once')).toBe(false);
    expect(canSendInviteToken()).toBe(false);
  });
});

describe('m-01: retry result follows the same recovery path', () => {
  beforeEach(() => window.sessionStorage.clear());

  it.each([
    ['confirm invalid', { kind: 'confirm_invalid' }],
    ['accept 4xx after a lost response', { kind: 'client_error', status: 403 }],
  ] as const)(
    'after a retry, %s shows the recovery message and deletes the token',
    (_label, response) => {
      storeInviteToken('m01-token');
      applyInviteSettlement({ kind: 'retryable', reason: 'no_response' }, 1);
      const result = applyInviteSettlement(response, 2);
      expect(result.view).toBe('already_accepted');
      expect(result.action).toBe('delete');
      expect(readInviteToken()).toBeNull();
    },
  );
});

describe('M-01: settled-record cap fails closed instead of evicting old records', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('does not let token 1 back in after a 21st token is refused', () => {
    for (let i = 1; i <= MAX_INVITE_RECORDS; i += 1) {
      storeInviteToken(`cap-tok-${i}`);
      applyInviteSettlement({ kind: 'accepted' }, 1);
    }
    expect(storeInviteToken('cap-tok-21')).toBe(false);
    expect(storeInviteToken('cap-tok-1')).toBe(false);
    expect(buildInviteAcceptRequest('cap-tok-1')).toBeNull();
  });
});

describe('M-01: a failed settlement record is never treated as a normal settlement', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('blocks reuse when the settled record cannot be written', () => {
    storeInviteToken('write-fail-tok');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const result = applyInviteSettlement({ kind: 'accepted' }, 1);
    spy.mockRestore();
    expect(result.view).toBe('blocked');
    expect(canSendInviteToken()).toBe(false);
    expect(storeInviteToken('write-fail-tok')).toBe(false);
  });

  it('blocks reuse when the raw token cannot be removed', () => {
    storeInviteToken('remove-fail-tok');
    const spy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const result = applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    spy.mockRestore();
    expect(result.view).toBe('blocked');
    expect(canSendInviteToken()).toBe(false);
    expect(buildInviteConfirmRequest('remove-fail-tok')).toBeNull();
  });
});

describe('M-02: budget records keep their counts at the cap', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a 21st token instead of resetting an older token budget', () => {
    for (let i = 1; i <= MAX_INVITE_RECORDS; i += 1) {
      expect(consumeInviteRequestBudget(`bud-${i}`, 'confirm')).toBe(true);
    }
    expect(consumeInviteRequestBudget('bud-21', 'confirm')).toBe(false);
    expect(consumeInviteRequestBudget('bud-1', 'confirm')).toBe(true);
    expect(consumeInviteRequestBudget('bud-1', 'confirm')).toBe(false);
  });
});

describe('M-02: the second accept needs a retryable first outcome', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a second accept when no outcome was recorded', () => {
    expect(consumeInviteRequestBudget('acc-pol-1', 'accept')).toBe(true);
    expect(consumeInviteRequestBudget('acc-pol-1', 'accept')).toBe(false);
  });

  it('refuses the retry after a non-retryable first outcome', () => {
    expect(consumeInviteRequestBudget('acc-pol-3', 'accept')).toBe(true);
    recordInviteOutcome('acc-pol-3', 'accept', { kind: 'client_error', status: 403 });
    expect(consumeInviteRequestBudget('acc-pol-3', 'accept')).toBe(false);
  });

  it('allows one retry after a retryable outcome and never a third accept', () => {
    expect(consumeInviteRequestBudget('acc-pol-2', 'accept')).toBe(true);
    recordInviteOutcome('acc-pol-2', 'accept', { kind: 'retryable', reason: 'network' });
    expect(consumeInviteRequestBudget('acc-pol-2', 'accept')).toBe(true);
    recordInviteOutcome('acc-pol-2', 'accept', { kind: 'retryable', reason: 'server' });
    expect(consumeInviteRequestBudget('acc-pol-2', 'accept')).toBe(false);
  });
});
