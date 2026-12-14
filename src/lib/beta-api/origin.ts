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
