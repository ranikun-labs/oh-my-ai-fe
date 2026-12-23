// Google 로그인(OIDC) 스위치 두 개의 단일 원본. RPL-557. 기본 꺼짐.
// 값이 정확히 'true'일 때만 켠다. 빈 값·그 밖의 값은 모두 꺼짐이다(fail-closed).
// 실제 켜짐 조건은 DEVAI_AUTH_ENABLED와 승인 Beta API Origin도 함께 본다(lib/beta-api/google-login.ts).
// 별도 파일인 이유: 테스트에서 스위치만 바꿔 켜짐·꺼짐 경로를 함께 시험하기 위해서다(devai-auth-flag.ts와 같은 이유).
// 이 스위치는 Google에서 돌아온 뒤의 화면(로그인 완료, 가입 확인, 연결 해제)을 켠다. 버튼은 아래 스위치도 켜야 보인다.
export const DEVAI_GOOGLE_LOGIN_ENABLED: boolean =
  import.meta.env.VITE_DEVAI_GOOGLE_LOGIN_ENABLED === 'true';

// 'Google로 계속하기' 버튼과 Google 가입 안내를 보이는 스위치. 위 스위치도 켜져 있을 때만 효과가 있다.
export const DEVAI_GOOGLE_BUTTON_ENABLED: boolean =
  import.meta.env.VITE_DEVAI_GOOGLE_BUTTON_ENABLED === 'true';
