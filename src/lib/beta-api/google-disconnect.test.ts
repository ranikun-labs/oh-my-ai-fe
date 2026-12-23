// 해제와 Google 스위치가 모두 정확히 'true'인 빌드에서만 Google 이용자의 해제가 열린다.
describe('Google 연결 해제 스위치', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    sessionStorage.clear();
  });

  it.each([
    ['true', 'true', true],
    ['true', undefined, false],
    [undefined, 'true', false],
    ['true', 'TRUE', false],
    ['1', 'true', false],
    [undefined, undefined, false],
  ])('해제 %j, Google %j이면 %s', async (disconnect, google, expected) => {
    vi.resetModules();
    vi.stubEnv('VITE_BETA_API_ORIGIN', 'https://api.devai.ranikunlabs.com');
    vi.stubEnv('VITE_DEVAI_DISCONNECT_ENABLED', disconnect);
    vi.stubEnv('VITE_DEVAI_GOOGLE_LOGIN_ENABLED', google);
    const mod = await import('@/lib/beta-api/google-disconnect');
    mod.setGoogleDisconnect('google');
    expect(mod.googleDisconnectAvailable()).toBe(expected);
    expect(mod.readGoogleDisconnect()).toBe(expected ? 'google' : null);
  });
});
