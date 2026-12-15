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
  applySettlementForRequest,
  beginInviteAttempt,
  inviteRequestHold,
  MAX_INVITE_RECORDS,
  settleInviteAttempt,
  type InviteResponse,
} from '@/pages/beta/inviteState';
import { buildInviteAcceptRequest, buildInviteConfirmRequest } from '@/pages/beta/inviteRequest';
import { INVITE_TOKEN_TRANSPORT } from '@/constants/beta-api';
import { sha256Hex } from '@/lib/sha256';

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
    // 계약 변경(BE 확정): 400만 무효(종결)다. 404·403·422 등은 토큰을 지우지 않는다.
    ['accept 400', { kind: 'client_error', status: 400 }, 1, 'delete', 'invalid'],
    ['accept 404', { kind: 'client_error', status: 404 }, 1, 'keep', 'unavailable'],
    ['accept 403', { kind: 'client_error', status: 403 }, 1, 'keep', 'general_error'],
    ['accept 405', { kind: 'client_error', status: 405 }, 1, 'keep', 'general_error'],
    ['accept 422', { kind: 'client_error', status: 422 }, 1, 'keep', 'general_error'],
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
    ['accept 400', { kind: 'client_error', status: 400 }],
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
    ['accept 400 after a lost response', { kind: 'client_error', status: 400 }],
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

const REQUESTS_KEY = 'omai.beta.inviteRequests';

// 같은 토큰의 확인을 유효 판정으로 끝낸다(수락 시작의 전제, R-04).
function confirmValidState(token: string): void {
  const confirm = begin(token, 'confirm');
  settleInviteAttempt(token, 'confirm', confirm.id, { kind: 'confirm_valid' });
}

// 테스트용: 시작이 거부되면 실패를 명확히 한다.
function begin(token: string, op: 'confirm' | 'accept') {
  const begun = beginInviteAttempt(token, op);
  if (!begun) throw new Error(`begin refused: ${op}`);
  return begun;
}

describe('M-02: cap keeps request state (no eviction)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a 21st token and keeps an older token state', () => {
    for (let i = 1; i <= MAX_INVITE_RECORDS; i += 1) {
      const b = begin(`bud-${i}`, 'confirm');
      expect(
        settleInviteAttempt(`bud-${i}`, 'confirm', b.id, { kind: 'retryable', reason: 'network' }),
      ).toBe(true);
    }
    expect(beginInviteAttempt('bud-21', 'confirm')).toBeNull();
    const retry = begin('bud-1', 'confirm');
    expect(retry.attempt).toBe(2);
    expect(
      settleInviteAttempt('bud-1', 'confirm', retry.id, { kind: 'retryable', reason: 'server' }),
    ).toBe(true);
    expect(beginInviteAttempt('bud-1', 'confirm')).toBeNull();
  });
});

describe('Delta 13b: explicit request state transitions', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a second request for the same operation while the first is in flight', () => {
    begin('st-inflight-1', 'confirm');
    expect(beginInviteAttempt('st-inflight-1', 'confirm')).toBeNull();
  });

  it('allows one retry after a retryable outcome and ends at exhausted', () => {
    confirmValidState('st-retry-1');
    const first = begin('st-retry-1', 'accept');
    expect(first.attempt).toBe(1);
    expect(
      settleInviteAttempt('st-retry-1', 'accept', first.id, {
        kind: 'retryable',
        reason: 'network',
      }),
    ).toBe(true);
    const second = begin('st-retry-1', 'accept');
    expect(second.attempt).toBe(2);
    expect(
      settleInviteAttempt('st-retry-1', 'accept', second.id, {
        kind: 'retryable',
        reason: 'server',
      }),
    ).toBe(true);
    expect(beginInviteAttempt('st-retry-1', 'accept')).toBeNull();
  });

  it('ends the operation at done after a non-retryable outcome', () => {
    confirmValidState('st-done-1');
    const first = begin('st-done-1', 'accept');
    expect(
      settleInviteAttempt('st-done-1', 'accept', first.id, { kind: 'client_error', status: 403 }),
    ).toBe(true);
    expect(beginInviteAttempt('st-done-1', 'accept')).toBeNull();
  });

  it('keeps a finished confirm from finishing accept', () => {
    const confirm = begin('st-sep-1', 'confirm');
    expect(settleInviteAttempt('st-sep-1', 'confirm', confirm.id, { kind: 'confirm_valid' })).toBe(
      true,
    );
    expect(beginInviteAttempt('st-sep-1', 'accept')).not.toBeNull();
  });

  it('does not let an old request id settle the current request', () => {
    begin('st-stale-1', 'confirm');
    expect(
      settleInviteAttempt('st-stale-1', 'confirm', 'old-id', {
        kind: 'retryable',
        reason: 'network',
      }),
    ).toBe(false);
    expect(beginInviteAttempt('st-stale-1', 'confirm')).toBeNull();
  });

  it('keeps an in-flight request on hold until it is settled, with no automatic retry', () => {
    begin('st-hold-1', 'confirm');
    expect(inviteRequestHold('st-hold-1')).toBe('unknown');
    expect(beginInviteAttempt('st-hold-1', 'confirm')).toBeNull();
  });

  it.each([
    ['not JSON', '{not json'],
    ['schema mismatch', JSON.stringify({ abc: { confirm: { phase: 'weird', id: 'x' } } })],
    [
      'digest key not hex',
      JSON.stringify({ 'not-a-digest': { confirm: { phase: 'done', id: 'x' } } }),
    ],
  ])('fails closed on a corrupt record (%s) and does not overwrite it', (_label, raw) => {
    window.sessionStorage.setItem(REQUESTS_KEY, raw);
    expect(beginInviteAttempt('st-corrupt-1', 'confirm')).toBeNull();
    expect(inviteRequestHold('st-corrupt-1')).toBe('unknown');
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(raw);
  });
});

describe('Delta 13b: settlement is bound to the request that started it', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('preserves another token when the stored token hash differs from the request', () => {
    storeInviteToken('tok-A');
    const started = begin('tok-A', 'confirm');
    clearInviteToken();
    storeInviteToken('tok-B');
    const result = applySettlementForRequest(started.tokenHash, started.id, 'confirm', {
      kind: 'confirm_invalid',
    });
    expect(result).toEqual({ applied: false, reason: 'token_changed' });
    expect(readInviteToken()).toBe('tok-B');
    expect(canSendInviteToken()).toBe(true);
  });

  it('refuses a request id that does not match the current request', () => {
    storeInviteToken('tok-id');
    const started = begin('tok-id', 'confirm');
    const result = applySettlementForRequest(started.tokenHash, 'wrong-id', 'confirm', {
      kind: 'confirm_invalid',
    });
    expect(result).toEqual({ applied: false, reason: 'unknown_request' });
    expect(readInviteToken()).toBe('tok-id');
  });

  it('settles a matching request and processes a fresh token normally', () => {
    storeInviteToken('tok-normal');
    const confirm = begin('tok-normal', 'confirm');
    const valid = applySettlementForRequest(confirm.tokenHash, confirm.id, 'confirm', {
      kind: 'confirm_valid',
    });
    expect(valid).toEqual({
      applied: true,
      settlement: { action: 'keep', view: 'valid', canRetry: false },
    });
    const accept = begin('tok-normal', 'accept');
    const done = applySettlementForRequest(accept.tokenHash, accept.id, 'accept', {
      kind: 'accepted',
    });
    expect(done.applied).toBe(true);
    expect(readInviteToken()).toBeNull();
    expect(storeInviteToken('tok-normal')).toBe(false);
  });
});

describe('R-04: accept requires a recorded valid confirm (state level)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses accept when no confirm was made', () => {
    expect(beginInviteAttempt('r04-idle', 'accept')).toBeNull();
  });

  it.each([
    ['invalid', { kind: 'confirm_invalid' } as const],
    ['4xx', { kind: 'client_error', status: 404 } as const],
  ])('refuses accept after a confirm that ended %s', (_label, response) => {
    const token = `r04-end-${_label}`;
    const confirm = begin(token, 'confirm');
    settleInviteAttempt(token, 'confirm', confirm.id, response);
    expect(beginInviteAttempt(token, 'accept')).toBeNull();
  });

  it('refuses accept while the confirm is retryable, retrying, or exhausted', () => {
    const token = 'r04-retry-chain';
    const first = begin(token, 'confirm');
    settleInviteAttempt(token, 'confirm', first.id, { kind: 'retryable', reason: 'network' });
    expect(beginInviteAttempt(token, 'accept')).toBeNull();
    const second = begin(token, 'confirm');
    expect(beginInviteAttempt(token, 'accept')).toBeNull();
    settleInviteAttempt(token, 'confirm', second.id, { kind: 'retryable', reason: 'server' });
    expect(beginInviteAttempt(token, 'accept')).toBeNull();
  });

  it('allows accept only after confirm_valid', () => {
    confirmValidState('r04-valid');
    expect(beginInviteAttempt('r04-valid', 'accept')).not.toBeNull();
  });
});

describe('R-05: a response kind must match its operation', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses confirm + accepted without changing the state or the token', () => {
    storeInviteToken('r05-confirm');
    const confirm = begin('r05-confirm', 'confirm');
    const before = window.sessionStorage.getItem(REQUESTS_KEY);
    const result = applySettlementForRequest(confirm.tokenHash, confirm.id, 'confirm', {
      kind: 'accepted',
    });
    expect(result).toEqual({ applied: false, reason: 'kind_mismatch' });
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(before);
    expect(readInviteToken()).toBe('r05-confirm');
    const valid = applySettlementForRequest(confirm.tokenHash, confirm.id, 'confirm', {
      kind: 'confirm_valid',
    });
    expect(valid.applied).toBe(true);
  });

  it('refuses accept + confirm_valid without changing the state or the token', () => {
    storeInviteToken('r05-accept');
    confirmValidState('r05-accept');
    const accept = begin('r05-accept', 'accept');
    const before = window.sessionStorage.getItem(REQUESTS_KEY);
    const result = applySettlementForRequest(accept.tokenHash, accept.id, 'accept', {
      kind: 'confirm_valid',
    });
    expect(result).toEqual({ applied: false, reason: 'kind_mismatch' });
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(before);
    expect(readInviteToken()).toBe('r05-accept');
  });
});

describe('R-06: only records this code can create are accepted', () => {
  beforeEach(() => window.sessionStorage.clear());

  it.each([
    ['an empty entry', (digest: string) => ({ [digest]: {} })],
    [
      'accept without a valid confirm',
      (digest: string) => ({ [digest]: { accept: { phase: 'inflight', id: '1a-2b-3c' } } }),
    ],
    [
      'an outcome on accept',
      (digest: string) => ({
        [digest]: {
          confirm: { phase: 'done', id: '1a-2b-3c', outcome: 'valid' },
          accept: { phase: 'done', id: '1a-2b-3d', outcome: 'valid' },
        },
      }),
    ],
  ])('fails closed on %s and does not overwrite it', (_label, build) => {
    const token = 'r06-token';
    const raw = JSON.stringify(build(sha256Hex(token)));
    window.sessionStorage.setItem(REQUESTS_KEY, raw);
    expect(beginInviteAttempt(token, 'confirm')).toBeNull();
    expect(inviteRequestHold(token)).toBe('unknown');
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(raw);
  });
});

// 계약 변경: 403·404 등 400이 아닌 수락 실패는 초대를 무효로 종결하지 않는다(토큰을 지우지 않는다).
describe('accept failures other than 400 keep the token (BE contract)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it.each([403, 404, 405, 413, 415])('keeps the token after accept %s', (status) => {
    storeInviteToken('tok-keep-' + status);
    const result = applyInviteSettlement({ kind: 'client_error', status }, 1);
    expect(result.action).toBe('keep');
    expect(result.view).not.toBe('invalid');
    expect(readInviteToken()).toBe('tok-keep-' + status);
  });
});
