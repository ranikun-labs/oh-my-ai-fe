import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// 서버는 refresh·logout에 consumes=application/json을 요구한다. 본문이 없어도 JSON 헤더와 {}를 보내야 415가 나지 않는다.
const ORIGIN = APPROVED_BETA_API_ORIGIN;
const ok = (body: unknown = {}) => new Response(JSON.stringify(body), { status: 200 });

describe('본문 없는 POST도 JSON 요청이다', () => {
  it('refresh와 logout은 Content-Type: application/json과 {} 본문을 보낸다(credentials include 유지)', async () => {
    const fetchImpl = vi.fn(async (url: unknown) =>
      String(url).endsWith('/login') || String(url).endsWith('/refresh')
        ? ok({ accessToken: 'synthetic-token' })
        : ok(),
    );
    const client = createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.login({ loginId: 'synthetic', password: 'pw' });
    await client.refreshSession();
    await client.logout();
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    const byPath = (suffix: string) => calls.find(([u]) => u.endsWith(suffix));
    for (const suffix of [DEVAI_AUTH_PATHS.refresh, DEVAI_AUTH_PATHS.logout]) {
      const call = byPath(suffix);
      expect(call, suffix).toBeDefined();
      const init = call![1];
      expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
      expect(init.body).toBe('{}');
      expect(init.credentials).toBe('include');
    }
  });

  it('본문 없는 authorizedPost도 JSON 본문 {}을 보낸다', async () => {
    const fetchImpl = vi.fn(async (url: unknown) =>
      String(url).endsWith('/login') || String(url).endsWith('/refresh')
        ? ok({ accessToken: 'synthetic-token' })
        : ok(),
    );
    const client = createDevAiAuthClient({
      origin: ORIGIN,
      enabled: true,
      paths: DEVAI_AUTH_PATHS,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.login({ loginId: 'synthetic', password: 'pw' });
    await client.refreshSession();
    fetchImpl.mockClear();
    await client.authorizedPost('/api/v1/x');
    const init = (fetchImpl.mock.calls as unknown as [string, RequestInit][])[0][1];
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{}');
  });
});
