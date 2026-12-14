import {
  allowedInviteUrl,
  buildInviteAcceptRequest,
  buildInviteConfirmRequest,
  type InviteDestinations,
} from '@/pages/beta/inviteRequest';
import { applyInviteSettlement, readInviteToken, storeInviteToken } from '@/pages/beta/inviteState';

// 테스트용 허용 목적지. 실제 값은 beta-api.ts에 있고 현재 null이다. 여기서는 빌더 동작만 확인한다.
const DEST: InviteDestinations = {
  origin: 'https://api.test.example',
  paths: { confirm: '/api/beta/invite/check', accept: '/api/beta/invite/accept' },
};

describe('invite confirm and accept requests', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('sends the confirm check as a POST body with the token and never in the URL', () => {
    storeInviteToken('confirm-token-1');
    const request = buildInviteConfirmRequest('confirm-token-1', DEST);
    expect(request?.method).toBe('POST');
    expect(request?.url).toBe('https://api.test.example/api/beta/invite/check');
    expect(request?.url).not.toContain('confirm-token-1');
    expect(request?.body).toBe(JSON.stringify({ token: 'confirm-token-1' }));
  });

  it('builds no request with the approved destinations still unset (flag OFF)', () => {
    storeInviteToken('confirm-token-off');
    expect(buildInviteConfirmRequest('confirm-token-off')).toBeNull();
    expect(buildInviteAcceptRequest('confirm-token-off')).toBeNull();
  });

  it('sends accept as a POST body and keeps the token out of the URL', () => {
    storeInviteToken('accept-token-5');
    const request = buildInviteAcceptRequest('accept-token-5', DEST);
    expect(request?.url).not.toContain('accept-token-5');
    expect(request?.body).toContain('accept-token-5');
  });
});

describe('M-01: settled token stays dead after re-storing', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('keeps a settled token blocked for confirm and accept after the same token is stored again', () => {
    storeInviteToken('dead-token-1');
    applyInviteSettlement({ kind: 'accepted' }, 1);
    expect(storeInviteToken('dead-token-1')).toBe(false);
    expect(readInviteToken()).toBeNull();
    expect(buildInviteConfirmRequest('dead-token-1', DEST)).toBeNull();
    expect(buildInviteAcceptRequest('dead-token-1', DEST)).toBeNull();
  });

  it('accepts a genuinely new token after an older one was settled', () => {
    storeInviteToken('dead-token-2');
    applyInviteSettlement({ kind: 'confirm_invalid' }, 1);
    expect(storeInviteToken('fresh-token-2')).toBe(true);
    expect(buildInviteConfirmRequest('fresh-token-2', DEST)).not.toBeNull();
  });
});

describe('M-02: retry budget enforced at request creation', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('builds at most two requests per operation (first + one retry), the third is null', () => {
    storeInviteToken('budget-token-1');
    expect(buildInviteAcceptRequest('budget-token-1', DEST)).not.toBeNull();
    expect(buildInviteAcceptRequest('budget-token-1', DEST)).not.toBeNull();
    expect(buildInviteAcceptRequest('budget-token-1', DEST)).toBeNull();
  });

  it('keeps the confirm and accept budgets independent', () => {
    storeInviteToken('budget-token-2');
    buildInviteAcceptRequest('budget-token-2', DEST);
    buildInviteAcceptRequest('budget-token-2', DEST);
    expect(buildInviteAcceptRequest('budget-token-2', DEST)).toBeNull();
    expect(buildInviteConfirmRequest('budget-token-2', DEST)).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-2', DEST)).not.toBeNull();
    expect(buildInviteConfirmRequest('budget-token-2', DEST)).toBeNull();
  });

  it('keeps the budget after a module reload (refresh) and after re-storing the same token', async () => {
    storeInviteToken('budget-token-3');
    const first = await import('@/pages/beta/inviteRequest');
    first.buildInviteAcceptRequest('budget-token-3', DEST);
    first.buildInviteAcceptRequest('budget-token-3', DEST);
    vi.resetModules();
    const reloaded = await import('@/pages/beta/inviteRequest');
    const state = await import('@/pages/beta/inviteState');
    state.storeInviteToken('budget-token-3');
    expect(reloaded.buildInviteAcceptRequest('budget-token-3', DEST)).toBeNull();
  });

  it('builds no request when sessionStorage throws', () => {
    storeInviteToken('budget-token-4');
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(buildInviteAcceptRequest('budget-token-4', DEST)).toBeNull();
    spy.mockRestore();
  });

  it('builds no request when the budget record cannot be written', () => {
    storeInviteToken('budget-token-5');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(buildInviteAcceptRequest('budget-token-5', DEST)).toBeNull();
    spy.mockRestore();
  });
});

describe('M-03: only the approved origin and fixed paths are allowed', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('allows exactly the approved origin plus a fixed path', () => {
    expect(allowedInviteUrl('confirm', DEST)).toBe(
      'https://api.test.example/api/beta/invite/check',
    );
  });

  it.each([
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
  ] as Array<[string, InviteDestinations]>)('refuses %s', (_label, destinations) => {
    storeInviteToken('m03-token');
    expect(buildInviteConfirmRequest('m03-token', destinations)).toBeNull();
    expect(allowedInviteUrl('confirm', destinations)).toBeNull();
  });

  it('refuses a path that carries the raw token', () => {
    storeInviteToken('m03-raw');
    const destinations = { ...DEST, paths: { ...DEST.paths, accept: '/api/m03-raw/accept' } };
    expect(buildInviteAcceptRequest('m03-raw', destinations)).toBeNull();
  });
});
