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
