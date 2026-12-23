// Identity 로그인 API 클라이언트. 계약 근거: platform-services dev 717cd68.
//   POST {APPROVED_BETA_API_ORIGIN}/api/v1/auth/login  요청 {"userId","password"}(이메일 아님)
//   200 {"status":200,"message":"…","data":{"accessToken","refreshToken"}}
//   오류 {"status","message","data":null} — 코드 필드 없음. 400 입력 검증, 401 아이디·비밀번호 오류, 500 기타.
// 동의 API 오류 형식({"error":code})과 달라 consent.ts 파서를 쓰지 않는다.
// 대상 URL이 null이거나 승인 Origin이 아니면 fetch를 부르지 않는다(기능 OFF 유지).
// 서버 message 원문은 읽지 않는다. 화면 문구는 호출자가 reason으로 FE에서 정한다.
// refreshToken은 응답에 있어도 읽지 않고 버린다(/refresh는 CORS 차단이라 쓸 수 없다). 만료되면 재로그인한다.
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { readRetryAfter } from '@/lib/beta-api/rate-limit';

export interface LoginInput {
  userId: string;
  password: string;
}

export type LoginFailure =
  | 'invalid_input' // 400
  | 'bad_credentials' // 401. 예전 서버의 403 DEV_AI_NOT_GRANTED도 여기로 묶는다(auth-session.ts)
  | 'server' // 500
  | 'malformed' // 200인데 본문이 계약과 다름
  | 'network' // 응답 유실·네트워크 오류
  | 'rate_limited' // 429
  | 'failed'; // 503·잠금 등 그 밖 모든 상태

export type LoginResult =
  | { kind: 'ok'; accessToken: string }
  | { kind: 'unavailable' }
  | { kind: 'error'; reason: LoginFailure; retryAfter?: number };

// 승인 Origin과 정확히 같은 https 주소만 허용한다. 그 밖의 값은 null(호출 안 함).
export function parseLoginUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== APPROVED_BETA_API_ORIGIN) return null;
    if (url.username || url.password || url.hash || url.search) return null;
    return url.href === value ? value : null;
  } catch {
    return null;
  }
}

function readAccessToken(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const data = (body as { data?: unknown }).data;
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const token = (data as { accessToken?: unknown }).accessToken;
  // 비어 있지 않고 공백·제어 문자가 없는 문자열만 받는다(Authorization 헤더에 그대로 쓰이므로).
  if (typeof token !== 'string' || token === '' || /\s/.test(token)) return null;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return token;
}

function classify(status: number): LoginFailure {
  if (status === 400) return 'invalid_input';
  if (status === 401) return 'bad_credentials';
  if (status === 500) return 'server';
  return 'failed';
}

export interface LoginApiConfig {
  url: string | null;
  // 테스트나 다른 실행 환경용 주입점. 없으면 호출 시점의 전역 fetch를 쓴다.
  fetchImpl?: typeof fetch;
}

export function createLoginApi(config: LoginApiConfig) {
  const url = parseLoginUrl(config.url);

  return {
    isAvailable: () => url !== null,
    // 재시도하지 않는다. 비밀번호와 토큰은 저장·로그에 남기지 않는다.
    async login(input: LoginInput): Promise<LoginResult> {
      if (url === null) return { kind: 'unavailable' };
      const doFetch = config.fetchImpl ?? globalThis.fetch;
      let res: Response;
      try {
        res = await doFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ userId: input.userId, password: input.password }),
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
        });
      } catch {
        return { kind: 'error', reason: 'network' };
      }
      if (res.status === 429)
        return { kind: 'error', reason: 'rate_limited', ...readRetryAfter(res) };
      if (res.status !== 200) return { kind: 'error', reason: classify(res.status) };
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { kind: 'error', reason: 'malformed' };
      }
      const accessToken = readAccessToken(body);
      return accessToken === null
        ? { kind: 'error', reason: 'malformed' }
        : { kind: 'ok', accessToken };
    },
  };
}
