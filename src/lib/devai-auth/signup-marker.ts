// 이메일 가입의 가입 표식(RPL-673). 가입 응답이 준 원문을 이 탭의 sessionStorage에만 둔다.
// 주소·로그·오류 문구·분석 기록에 넣지 않는다. 인증을 마치거나 새 가입을 시작하면 지운다.
// 저장소를 쓸 수 없으면 표식을 못 남기므로 가입을 성공으로 보지 않는다.
const KEY = 'omai.devai.signupMarker';
const MARKER = /^[A-Za-z0-9_-]{16,256}$/;

export function isSignupMarker(value: unknown): value is string {
  return typeof value === 'string' && MARKER.test(value);
}

export function saveSignupMarker(marker: string): boolean {
  try {
    window.sessionStorage.setItem(KEY, marker);
    return true;
  } catch {
    return false;
  }
}

export function readSignupMarker(): string | null {
  try {
    const value = window.sessionStorage.getItem(KEY);
    return isSignupMarker(value) ? value : null;
  } catch {
    return null;
  }
}

export function clearSignupMarker(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // 저장소를 쓸 수 없으면 남은 값도 읽히지 않는다(읽기도 실패한다).
  }
}
