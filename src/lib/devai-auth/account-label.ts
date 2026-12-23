// 허용 화면에 보일 계정 표시. 원래 아이디와 전체 이메일은 이 함수 밖으로 나가지 않는다.
// 별표 수는 고정이라 길이가 드러나지 않는다. 서버의 아이디 규칙(영문 소문자·숫자·`.`·`_`·`-`, 4~32자)과 다르면 표시하지 않는다.
const LOGIN_ID = /^[a-z0-9._-]{4,32}$/;
const MASKED_EMAIL = /^[^\s@*]{1,2}\*{3}@[^\s@*]+$/u;

export function maskLoginId(loginId: string): string | null {
  const id = loginId.toLowerCase();
  if (!LOGIN_ID.test(id)) return null;
  // 짧은 아이디는 거의 다 보이게 되므로 두 글자만 남긴다.
  return `${id.slice(0, id.length >= 8 ? 4 : 2)}****`;
}

// 서버가 이미 가려 준 이메일만 받는다. 가리지 않은 값이 오면 표시하지 않는다.
export function readMaskedEmail(value: unknown): string | null {
  return typeof value === 'string' && MASKED_EMAIL.test(value) ? value : null;
}

// 두 Access 토큰이 같은 계정의 것인지 본다. 화면의 계정 표시를 이어 쓸지 정할 때만 쓴다. 서명을 확인하지 않으므로 권한 판단에 쓰지 않는다.
// 읽은 식별값은 견준 뒤 버린다. 읽지 못하면 다른 계정으로 본다.
export function isSameAccount(before: string, after: string): boolean {
  const subject = readSubject(before);
  return subject !== null && subject === readSubject(after);
}

function readSubject(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    const sub = (payload as { sub?: unknown } | null)?.sub;
    return typeof sub === 'string' && sub !== '' ? sub : null;
  } catch {
    return null;
  }
}
