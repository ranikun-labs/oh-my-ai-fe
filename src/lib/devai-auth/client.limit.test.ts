import { DEVAI_AUTH_PATHS, DEVAI_EMAIL_VERIFICATION_LOCK_MS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// 이메일 인증 시도 초과(429 가정) 뒤 15분 임시 제한. 모든 값은 합성이다.
const ORIGIN = APPROVED_BETA_API_ORIGIN;
const pathOf = (url: unknown) => String(url).replace(ORIGIN, '');
const json = (status: number) => new Response(null, { status });

function make(fetchImpl: typeof fetch) {
  return createDevAiAuthClient({
    origin: ORIGIN,
    enabled: true,
    paths: DEVAI_AUTH_PATHS,
    fetchImpl,
  });
}

describe('이메일 인증 시도 초과', () => {
  afterEach(() => vi.restoreAllMocks());

  it('기본 제한은 15분이다', () => {
    expect(DEVAI_EMAIL_VERIFICATION_LOCK_MS).toBe(15 * 60 * 1000);
  });

  it('확인이 429면 rate_limited이고, 그 뒤 재발급·재확인은 요청을 보내지 않는다', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(429));
    const client = make(fetchImpl as unknown as typeof fetch);
    expect(await client.confirmEmailVerification({ email: 'a@example.test', code: 'x' })).toEqual({
      kind: 'error',
      reason: 'rate_limited',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(client.verificationLockedUntil('a@example.test')).not.toBeNull();
    // 재발급으로 제한을 우회하지 못한다(대소문자·공백이 달라도 같은 이메일).
    expect(await client.requestEmailVerification(' A@Example.test ')).toEqual({
      kind: 'error',
      reason: 'rate_limited',
    });
    expect(await client.confirmEmailVerification({ email: 'a@example.test', code: 'y' })).toEqual({
      kind: 'error',
      reason: 'rate_limited',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('다른 이메일은 영향을 받지 않는다', async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      const email = (JSON.parse(String(init.body)) as { email: string }).email;
      return pathOf(url) === DEVAI_AUTH_PATHS.emailVerificationConfirm && email === 'a@example.test'
        ? json(429)
        : json(200);
    });
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.confirmEmailVerification({ email: 'a@example.test', code: 'x' });
    expect(await client.requestEmailVerification('b@example.test')).toEqual({ kind: 'ok' });
  });

  it('15분이 지나면 다시 시도할 수 있다', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValue(json(200));
    const client = make(fetchImpl as unknown as typeof fetch);
    await client.confirmEmailVerification({ email: 'a@example.test', code: 'x' });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + DEVAI_EMAIL_VERIFICATION_LOCK_MS + 1);
    expect(client.verificationLockedUntil('a@example.test')).toBeNull();
    expect(await client.requestEmailVerification('a@example.test')).toEqual({ kind: 'ok' });
  });

  it('서버가 거절한 확인을 성공으로 보이지 않는다(400은 invalid_input)', async () => {
    const client = make(vi.fn().mockResolvedValue(json(400)) as unknown as typeof fetch);
    expect(await client.confirmEmailVerification({ email: 'a@example.test', code: 'x' })).toEqual({
      kind: 'error',
      reason: 'invalid_input',
    });
    expect(client.verificationLockedUntil('a@example.test')).toBeNull();
  });
});
