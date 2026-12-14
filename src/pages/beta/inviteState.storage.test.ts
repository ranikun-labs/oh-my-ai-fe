import {
  applyInviteSettlement,
  beginInviteAttempt,
  canSendInviteToken,
  inviteStoreBlock,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// 저장소 읽기·삭제가 모두 실패하는 경우. 이 파일은 모듈 상태를 따로 가지므로 다른 테스트에 번지지 않는다.
describe('M-01 residual: unreadable token storage never settles as a normal outcome', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('returns blocked when getItem and removeItem both throw during settlement', () => {
    storeInviteToken('io-token-1');
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const result = applyInviteSettlement({ kind: 'accepted' }, 1);
    getSpy.mockRestore();
    removeSpy.mockRestore();
    expect(result.view).toBe('blocked');
    expect(result.action).toBe('keep');
  });

  it('keeps the page blocked after storage recovers', () => {
    expect(canSendInviteToken()).toBe(false);
    expect(inviteStoreBlock('io-token-2')).toBe('unavailable');
    expect(beginInviteAttempt('io-token-1', 'confirm')).toBeNull();
  });
});
