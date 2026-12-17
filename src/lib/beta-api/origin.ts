// 주소 형식 검증. 주입 지점(client 생성)에서만 쓴다.

// Beta API Origin: https, 호스트와 포트만 허용한다. userinfo·path·query·fragment가 있으면 거부한다.
// `new URL(v).origin === v`로 맞춰, 뒤에 `/`나 `?`가 붙은 값도 거부한다.
export function parseApiOrigin(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.origin === value ? value : null;
  } catch {
    return null;
  }
}

// 승인된 Beta API Origin(확정, RPL-519). 이 값과 문자열이 정확히 같을 때만 통과한다(M-02).
// 다른 https Origin, 경로·포트가 붙은 값, 대소문자·끝 슬래시 차이도 모두 null로 막는다.
export const APPROVED_BETA_API_ORIGIN = 'https://api.devai.ranikunlabs.com';

export function parseApprovedApiOrigin(value: string | null): string | null {
  return value === APPROVED_BETA_API_ORIGIN ? value : null;
}

// 승인된 OAuth issuer Origin. 동의 확정 뒤 nonce를 실어 이동하는 목적지라 승인 상수와 정확히 같을 때만 쓴다(Beta API Origin과 같은 방식, O-1).
// 근거: 계약 platform-v2-auth-contract.md(harness-foundation-docs 결정 브랜치) L2603 RPL-447 Owner 결정 2026-12-15("oauth.devai.ranikunlabs.com 은 OAuth 전용"),
// L2949 `OAUTH_ISSUER` = https://oauth.devai.ranikunlabs.com, oh-my-ai server/deploy/OAUTH-LAMBDA.md:235 기본값. 계약은 미발효이므로 Owner 확인 전 활성화 금지.
// 값이 바뀌거나 빌드 변환으로 주입할 때는 이 상수 한 곳만 바꾼다. null이면 nonce 이동이 불가능해 허용 확정이 막힌다.
export const APPROVED_OAUTH_ISSUER_ORIGIN: string | null = 'https://oauth.devai.ranikunlabs.com';

export function parseApprovedOauthOrigin(value: string | null): string | null {
  return APPROVED_OAUTH_ISSUER_ORIGIN !== null && value === APPROVED_OAUTH_ISSUER_ORIGIN
    ? value
    : null;
}

// MCP 서버 호스트 허용 목록(확정). 이 호스트와 정확히 같을 때만 허용한다(m-2).
export const MCP_HOST_ALLOWLIST = ['mcp.devai.ranikunlabs.com'] as const;

// MCP 서버 주소는 허용 목록 호스트의 https 전체 URL(path 포함)만 허용한다. userinfo·fragment·'@'·'#'를 거부한다.
// 끝 점(trailing dot), IP 리터럴, punycode 우회도 정확 비교에서 걸러진다.
export function parseMcpServerUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (url.hash) return null;
    if (!(MCP_HOST_ALLOWLIST as readonly string[]).includes(url.hostname)) return null;
    if (
      /^[0-9.]+$/.test(url.hostname) ||
      url.hostname.includes('[') ||
      url.hostname.includes('xn--')
    )
      return null;
    // m3: 원문에 '#'나 '@'가 있으면 거부하고, 정규화된 href가 원문과 같아야 한다.
    if (value.includes('#') || value.includes('@')) return null;
    return url.href === value ? value : null;
  } catch {
    return null;
  }
}

// Identity 가입 주소 등 https 절대 주소 확인(NOTE). userinfo와 fragment를 거부하고, 원문과 href가 같아야 한다.
export function parseHttpsHref(value: string | null): string | null {
  if (!value) return null;
  if (value.includes('#') || value.includes('@')) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    return url.href === value ? value : null;
  } catch {
    return null;
  }
}
