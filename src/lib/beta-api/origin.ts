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

// MCP 서버 주소는 전체 URL(path 포함)을 허용하는 별도 규칙이다. userinfo와 fragment는 거부한다.
export function parseMcpServerUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    if (url.hash) return null;
    return value;
  } catch {
    return null;
  }
}
