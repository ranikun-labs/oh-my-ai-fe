import { clearAccessToken } from '@/lib/beta-api/session';

describe('Bearer 공급 지점', () => {
  afterEach(() => {
    clearAccessToken();
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.resetModules();
  });

  it('플래그 꺼짐에서는 기존 보관소의 토큰을 읽는다', async () => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));
    const { defaultBearerProvider: off } = await import('@/lib/beta-api/bearer');
    const legacy = await import('@/lib/beta-api/session');
    legacy.setAccessToken('legacy-token');
    expect(off()).toBe('legacy-token');
  });

  it('플래그 켜짐에서는 새 클라이언트의 Access를 읽고 기존 보관소는 읽지 않는다', async () => {
    vi.resetModules();
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: true }));
    const { defaultBearerProvider: on } = await import('@/lib/beta-api/bearer');
    const legacy = await import('@/lib/beta-api/session');
    legacy.setAccessToken('legacy-token');
    // 새 클라이언트는 로그아웃 상태라 null이다(스위치 on이어도 Origin 환경값이 없으면 호출 불가).
    expect(on()).toBeNull();
  });
});
