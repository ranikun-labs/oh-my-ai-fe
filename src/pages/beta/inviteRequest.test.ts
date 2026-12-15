import {
  allowedInviteUrl,
  buildInviteAcceptRequest,
  buildInviteConfirmRequest,
  type InviteDestinations,
} from '@/pages/beta/inviteRequest';
import {
  applyInviteSettlement,
  readInviteToken,
  settleInviteAttempt,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// 운영 빌더는 beta-api.ts의 승인 상수만 읽는다. 여기서는 그 상수를 승인 정책 값으로 맞춰 빌더 동작을 확인한다.
// 전제 변경(M-02 통합): 테스트 Origin을 APPROVED_BETA_API_ORIGIN과 같은 값으로 바꿨다. 검증 강도는 그대로(미승인 Origin 거부 케이스 유지).
vi.mock('@/constants/beta-api', () => ({
  BETA_API_ORIGIN: 'https://api.devai.ranikunlabs.com',
  BETA_API_ENDPOINTS: {
    inviteCheckPath: '/api/beta/invite/check',
    inviteAcceptPath: '/api/beta/invite/accept',
  },
}));

// 승인 목적지 테스트 값(위 mock과 같다). 내부 검증 함수 allowedInviteUrl의 세 번째 인자로 넘긴다.
const DEST: InviteDestinations = {
  origin: 'https://api.devai.ranikunlabs.com',
  paths: { confirm: '/api/beta/invite/check', accept: '/api/beta/invite/accept' },
};

describe('invite confirm and accept requests', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('sends the confirm check as a POST body with the token and never in the URL', () => {
    storeInviteToken('confirm-token-1');
    const request = buildInviteConfirmRequest('confirm-token-1');
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('https://api.devai.ranikunlabs.com/api/beta/invite/check');
    expect(request?.url).not.toContain('confirm-token-1');
    expect(request?.body).toBe(JSON.stringify({ token: 'confirm-token-1' }));
  });

  it('sends accept as a POST with the exact body {token} and keeps the token out of the URL', () => {
    storeInviteToken('accept-token-5');
    confirmValid('accept-token-5');
    const request = buildInviteAcceptRequest('accept-token-5');
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('https://api.devai.ranikunlabs.com/api/beta/invite/accept');
    expect(request?.url).not.toContain('accept-token-5');
    expect(request?.body).toBe(JSON.stringify({ token: 'accept-token-5' }));
  });

  it('builds no request when the requested token differs from the stored token', () => {
    storeInviteToken('stored-A');
    expect(buildInviteAcceptRequest('other-B')).toBeNull();
    expect(buildInviteConfirmRequest('other-B')).toBeNull();
  });
});

describe('M-01: settled token stays dead after re-storing', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('keeps a settled token blocked for confirm and accept after the same token is stored again', () => {
    storeInviteToken('dead-token-1');
    applyInviteSettlement({ kind: 'accepted' }, 1);
    expect(storeInviteToken('dead-token-1')).toBe(false);
    expect(readInviteToken()).toBeNull();
    expect(buildInviteConfirmRequest('dead-token-1')).toBeNull();
    expect(buildInviteAcceptRequest('dead-token-1')).toBeNull();
  });

  it('refuses a settled token even when the approved destinations are set (N-01)', () => {
    storeInviteToken('n01-token');
    applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    expect(buildInviteConfirmRequest('n01-token')).toBeNull();
    expect(buildInviteAcceptRequest('n01-token')).toBeNull();
    expect(storeInviteToken('n01-token')).toBe(false);
  });

  it('refuses a token whose settlement could not be recorded, even with approved destinations (N-01)', () => {
    storeInviteToken('n01-blocked');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const result = applyInviteSettlement({ kind: 'accepted' }, 1);
    spy.mockRestore();
    expect(result.view).toBe('blocked');
    expect(buildInviteAcceptRequest('n01-blocked')).toBeNull();
  });

  it('accepts a genuinely new token after an older one was settled', () => {
    storeInviteToken('dead-token-2');
    applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    expect(storeInviteToken('fresh-token-2')).toBe(true);
    expect(buildInviteConfirmRequest('fresh-token-2')).not.toBeNull();
  });
});

const REQUESTS_KEY = 'omai.beta.inviteRequests';

// 수락은 같은 토큰의 유효 확인(confirm_valid)이 기록된 뒤에만 시작한다(R-04). 준비용 헬퍼.
function confirmValid(token: string) {
  const confirm = buildInviteConfirmRequest(token);
  if (!confirm) throw new Error('confirm refused');
  settleInviteAttempt(token, 'confirm', confirm.id, { kind: 'confirm_valid' });
}

describe('M-02: request state gates every request at the builder', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses a second confirm while the first is in flight', () => {
    storeInviteToken('budget-token-1');
    expect(buildInviteConfirmRequest('budget-token-1')).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-1')).toBeNull();
  });

  it('refuses a retry before the first accept outcome is recorded', () => {
    storeInviteToken('budget-token-2');
    confirmValid('budget-token-2');
    expect(buildInviteAcceptRequest('budget-token-2')).not.toBeNull();
    expect(buildInviteAcceptRequest('budget-token-2')).toBeNull();
  });

  it('allows one accept retry after a retryable outcome, then refuses a third', () => {
    storeInviteToken('budget-token-3');
    confirmValid('budget-token-3');
    const first = buildInviteAcceptRequest('budget-token-3');
    if (!first) throw new Error('first accept refused');
    settleInviteAttempt('budget-token-3', 'accept', first.id, {
      kind: 'retryable',
      reason: 'no_response',
    });
    const second = buildInviteAcceptRequest('budget-token-3');
    if (!second) throw new Error('retry refused');
    expect(second.attempt).toBe(2);
    settleInviteAttempt('budget-token-3', 'accept', second.id, {
      kind: 'retryable',
      reason: 'no_response',
    });
    expect(buildInviteAcceptRequest('budget-token-3')).toBeNull();
  });

  it('keeps an in-flight request on hold after a module reload (refresh)', async () => {
    storeInviteToken('budget-token-4');
    const first = await import('@/pages/beta/inviteRequest');
    expect(first.buildInviteConfirmRequest('budget-token-4')).not.toBeNull();
    vi.resetModules();
    const reloaded = await import('@/pages/beta/inviteRequest');
    const state = await import('@/pages/beta/inviteState');
    state.storeInviteToken('budget-token-4');
    expect(reloaded.buildInviteConfirmRequest('budget-token-4')).toBeNull();
  });

  it('a finished confirm does not block the accept', () => {
    storeInviteToken('budget-token-5');
    const confirm = buildInviteConfirmRequest('budget-token-5');
    if (!confirm) throw new Error('confirm refused');
    settleInviteAttempt('budget-token-5', 'confirm', confirm.id, { kind: 'confirm_valid' });
    expect(buildInviteAcceptRequest('budget-token-5')).not.toBeNull();
  });

  it('a corrupt request state blocks every request and is not overwritten', () => {
    storeInviteToken('budget-token-6');
    const raw = '{"broken": ';
    window.sessionStorage.setItem(REQUESTS_KEY, raw);
    expect(buildInviteConfirmRequest('budget-token-6')).toBeNull();
    expect(buildInviteAcceptRequest('budget-token-6')).toBeNull();
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(raw);
  });

  it('builds no accept request when sessionStorage reads fail after a valid confirm', () => {
    // 정상 저장소에서 유효 확인까지 끝낸 뒤에만 장애를 넣는다. 그래야 null이 R-04 선행 조건이 아니라 장애 때문임을 본다.
    storeInviteToken('budget-token-7');
    confirmValid('budget-token-7');
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(buildInviteAcceptRequest('budget-token-7')).toBeNull();
    spy.mockRestore();
  });

  it('sends no accept request when the request state cannot be written after a valid confirm', () => {
    storeInviteToken('budget-token-8');
    confirmValid('budget-token-8');
    const before = window.sessionStorage.getItem(REQUESTS_KEY);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(buildInviteAcceptRequest('budget-token-8')).toBeNull();
    spy.mockRestore();
    expect(window.sessionStorage.getItem(REQUESTS_KEY)).toBe(before);
  });

  it('a fresh token is still processed normally: confirm, then accept', () => {
    storeInviteToken('fresh-normal-1');
    const confirm = buildInviteConfirmRequest('fresh-normal-1');
    if (!confirm) throw new Error('confirm refused');
    settleInviteAttempt('fresh-normal-1', 'confirm', confirm.id, { kind: 'confirm_valid' });
    expect(buildInviteAcceptRequest('fresh-normal-1')).not.toBeNull();
  });
});

describe('R-04: accept needs a recorded valid confirm (builder level)', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('refuses accept when no confirm was made', () => {
    storeInviteToken('r04-builder-1');
    expect(buildInviteAcceptRequest('r04-builder-1')).toBeNull();
  });

  it('refuses accept after a confirm that was not valid', () => {
    storeInviteToken('r04-builder-2');
    const confirm = buildInviteConfirmRequest('r04-builder-2');
    if (!confirm) throw new Error('confirm refused');
    settleInviteAttempt('r04-builder-2', 'confirm', confirm.id, { kind: 'confirm_invalid' });
    expect(buildInviteAcceptRequest('r04-builder-2')).toBeNull();
  });
});

describe('M-03: only the approved origin and fixed paths are allowed', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('allows exactly the approved origin plus the fixed path', () => {
    expect(allowedInviteUrl('confirm', DEST, DEST)).toBe(
      'https://api.devai.ranikunlabs.com/api/beta/invite/check',
    );
  });

  it.each([
    ['unapproved https origin', { ...DEST, origin: 'https://evil.example' }],
    [
      'unapproved path on the approved origin',
      { ...DEST, paths: { ...DEST.paths, confirm: '/api/other/check' } },
    ],
    [
      'external URL as path',
      { ...DEST, paths: { ...DEST.paths, confirm: 'https://evil.example/steal' } },
    ],
    ['query on path', { ...DEST, paths: { ...DEST.paths, confirm: '/api/beta/invite/check?x=1' } }],
    [
      'fragment on path',
      { ...DEST, paths: { ...DEST.paths, confirm: '/api/beta/invite/check#t' } },
    ],
    [
      'percent-encoded segment',
      { ...DEST, paths: { ...DEST.paths, confirm: '/api/%62eta/invite/check' } },
    ],
    ['path null', { ...DEST, paths: { ...DEST.paths, confirm: null } }],
    ['origin null', { ...DEST, origin: null }],
    ['origin with a path', { ...DEST, origin: 'https://api.devai.ranikunlabs.com/x' }],
    ['origin not https', { ...DEST, origin: 'http://api.test.example' }],
  ] as Array<[string, InviteDestinations]>)('refuses %s', (_label, requested) => {
    expect(allowedInviteUrl('confirm', requested, DEST)).toBeNull();
  });

  it('never puts the raw token into the approved URL', () => {
    storeInviteToken('m03-raw');
    confirmValid('m03-raw');
    expect(buildInviteAcceptRequest('m03-raw')?.url).not.toContain('m03-raw');
  });
});
