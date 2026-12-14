import {
  allowedInviteUrl,
  buildInviteAcceptRequest,
  buildInviteConfirmRequest,
  type InviteDestinations,
} from '@/pages/beta/inviteRequest';
import {
  applyInviteSettlement,
  readInviteToken,
  recordInviteOutcome,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// 운영 빌더는 beta-api.ts의 승인 상수만 읽는다. 여기서는 그 상수를 테스트 값으로 바꿔 빌더 동작을 확인한다.
vi.mock('@/constants/beta-api', () => ({
  BETA_API_ORIGIN: 'https://api.test.example',
  BETA_API_ENDPOINTS: {
    inviteCheckPath: '/api/beta/invite/check',
    inviteAcceptPath: '/api/beta/invite/accept',
  },
}));

// 승인 목적지 테스트 값(위 mock과 같다). 내부 검증 함수 allowedInviteUrl의 세 번째 인자로 넘긴다.
const DEST: InviteDestinations = {
  origin: 'https://api.test.example',
  paths: { confirm: '/api/beta/invite/check', accept: '/api/beta/invite/accept' },
};

describe('invite confirm and accept requests', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('sends the confirm check as a POST body with the token and never in the URL', () => {
    storeInviteToken('confirm-token-1');
    const request = buildInviteConfirmRequest('confirm-token-1');
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('https://api.test.example/api/beta/invite/check');
    expect(request?.url).not.toContain('confirm-token-1');
    expect(request?.body).toBe(JSON.stringify({ token: 'confirm-token-1' }));
  });

  it('sends accept as a POST with the exact body {token} and keeps the token out of the URL', () => {
    storeInviteToken('accept-token-5');
    const request = buildInviteAcceptRequest('accept-token-5');
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('https://api.test.example/api/beta/invite/accept');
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

  it('accepts a genuinely new token after an older one was settled', () => {
    storeInviteToken('dead-token-2');
    applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    expect(storeInviteToken('fresh-token-2')).toBe(true);
    expect(buildInviteConfirmRequest('fresh-token-2')).not.toBeNull();
  });
});

describe('M-02: retry budget enforced at request creation', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('builds at most two confirm requests (first + one retry), the third is null', () => {
    storeInviteToken('budget-token-1');
    expect(buildInviteConfirmRequest('budget-token-1')).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-1')).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-1')).toBeNull();
  });

  it('builds the second accept only after a retryable first outcome, and never a third', () => {
    storeInviteToken('budget-token-2');
    expect(buildInviteAcceptRequest('budget-token-2')).not.toBeNull();
    expect(buildInviteAcceptRequest('budget-token-2')).toBeNull();
    recordInviteOutcome('budget-token-2', 'accept', { kind: 'retryable', reason: 'no_response' });
    expect(buildInviteAcceptRequest('budget-token-2')).not.toBeNull();
    recordInviteOutcome('budget-token-2', 'accept', { kind: 'retryable', reason: 'no_response' });
    expect(buildInviteAcceptRequest('budget-token-2')).toBeNull();
  });

  it('keeps the confirm and accept budgets independent', () => {
    storeInviteToken('budget-token-3');
    buildInviteAcceptRequest('budget-token-3');
    expect(buildInviteConfirmRequest('budget-token-3')).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-3')).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-3')).toBeNull();
  });

  it('keeps the budget after a module reload (refresh) and after re-storing the same token', async () => {
    storeInviteToken('budget-token-4');
    const first = await import('@/pages/beta/inviteRequest');
    first.buildInviteConfirmRequest('budget-token-4');
    first.buildInviteConfirmRequest('budget-token-4');
    vi.resetModules();
    const reloaded = await import('@/pages/beta/inviteRequest');
    const state = await import('@/pages/beta/inviteState');
    state.storeInviteToken('budget-token-4');
    expect(reloaded.buildInviteConfirmRequest('budget-token-4')).toBeNull();
  });

  it('builds no request when sessionStorage throws', () => {
    storeInviteToken('budget-token-5');
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(buildInviteAcceptRequest('budget-token-5')).toBeNull();
    spy.mockRestore();
  });

  it('builds no request when the budget record cannot be written', () => {
    storeInviteToken('budget-token-6');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(buildInviteAcceptRequest('budget-token-6')).toBeNull();
    spy.mockRestore();
  });
});

describe('M-03: only the approved origin and fixed paths are allowed', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('allows exactly the approved origin plus the fixed path', () => {
    expect(allowedInviteUrl('confirm', DEST, DEST)).toBe(
      'https://api.test.example/api/beta/invite/check',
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
    ['origin with a path', { ...DEST, origin: 'https://api.test.example/x' }],
    ['origin not https', { ...DEST, origin: 'http://api.test.example' }],
  ] as Array<[string, InviteDestinations]>)('refuses %s', (_label, requested) => {
    expect(allowedInviteUrl('confirm', requested, DEST)).toBeNull();
  });

  it('never puts the raw token into the approved URL', () => {
    storeInviteToken('m03-raw');
    expect(buildInviteAcceptRequest('m03-raw')?.url).not.toContain('m03-raw');
  });
});
