// 로그인으로 받은 access token의 메모리 보관소. 이 모듈 변수가 유일한 저장 위치다.
// localStorage·sessionStorage·쿠키·URL·로그·DOM에는 쓰지 않는다. 새로고침하면 사라지고, 로그인 유지 정책은 없다(UNKNOWN → 유지 안 함).
// refreshToken은 받지도 보관하지도 않는다. /refresh는 CORS로 막혀 있어 쓸 수 없고, 쓰지 않는 장기 토큰을 들고 있을 이유가 없다.
// 새 로그인이 성공하면 Bearer가 바뀌므로 호출자는 동의 토큰부터 다시 받아야 한다(consent.ts의 Bearer 동일성 검사가 이를 강제한다).

let accessToken: string | null = null;

export function setAccessToken(value: string): void {
  accessToken = value;
}

// consent.ts의 BearerProvider 형태와 맞춘다.
export function getAccessToken(): string | null {
  return accessToken;
}

export function clearAccessToken(): void {
  accessToken = null;
}
