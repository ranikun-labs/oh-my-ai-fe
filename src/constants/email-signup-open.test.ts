import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

// 예전에 쓰던 변수. 지금은 읽지 않지만 배포 설정에 남아 있을 수 있다.
const OLD_FLAG = 'VITE_DEVAI_EMAIL_SIGNUP_ENABLED';

async function emailSignupOpen(signup: string, origin: string, oldFlag?: string) {
  vi.resetModules();
  vi.stubEnv('VITE_DEVAI_SIGNUP_OPEN', signup);
  vi.stubEnv('VITE_BETA_API_ORIGIN', origin);
  vi.stubEnv(OLD_FLAG, oldFlag);
  return (await import('@/constants/email-signup-open')).EMAIL_SIGNUP_OPEN;
}

describe('이메일 가입은 기본 기능(RPL-673)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock('@/constants/devai-auth-flag');
    vi.resetModules();
  });

  it.each([undefined, 'false', '', 'true', 'yes'])(
    '가입이 열린 빌드는 예전 변수가 %j여도 켜진다',
    async (oldFlag) => {
      expect(await emailSignupOpen('true', APPROVED_BETA_API_ORIGIN, oldFlag)).toBe(true);
    },
  );

  it.each([
    ['', APPROVED_BETA_API_ORIGIN],
    ['false', APPROVED_BETA_API_ORIGIN],
    ['true', ''],
    ['true', 'https://other.example.test'],
  ])('가입 %j, 주소 %j이면 예전 변수가 true여도 꺼진다', async (signup, origin) => {
    expect(await emailSignupOpen(signup, origin, 'true')).toBe(false);
  });

  it('Dev AI 인증이 꺼진 빌드는 가입과 주소가 맞아도 꺼진다', async () => {
    vi.doMock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));
    expect(await emailSignupOpen('true', APPROVED_BETA_API_ORIGIN, 'true')).toBe(false);
  });
});
