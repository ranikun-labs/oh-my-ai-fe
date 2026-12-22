// Dev AI Open Beta 인증 API(가입·이메일 인증·로그인·refresh·로그아웃) 연결 설정의 단일 원본. RPL-446.
//
// 주의: 아래 계약(harness-foundation-docs 계약 부록 J)은 아직 발효되지 않았다(#119 병합과 별도 Owner 발효 승인 필요).
// 경로·iss·aud는 "작성자 확정안"이라 Owner 확인 전 활성화 금지다. 값이 바뀌면 이 파일만 고친다.
// 기능은 기본 꺼짐이다. 켜는 변경은 Owner 확인 뒤 별도 PR로만 한다.

// 스위치 원본은 devai-auth-flag.ts다(파생값을 목 없이 시험하려고 분리). Owner 확인 전 활성화 금지.
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';

export { DEVAI_AUTH_ENABLED };

// 경로는 모두 POST이며 승인된 API Origin(APPROVED_BETA_API_ORIGIN) 아래에만 붙는다. 제품 `/api/v1/auth/login`과 분리된 경로다.
// 작성자 확정안: Owner 확인 전 활성화 금지.
export const DEVAI_AUTH_PATHS = {
  signup: '/api/v1/auth/dev-ai/signup',
  emailVerificationRequest: '/api/v1/auth/dev-ai/email-verification/request',
  emailVerificationConfirm: '/api/v1/auth/dev-ai/email-verification/confirm',
  login: '/api/v1/auth/dev-ai/session/login',
  refresh: '/api/v1/auth/dev-ai/session/refresh',
  logout: '/api/v1/auth/dev-ai/session/logout',
} as const;

// 동의 API 경로(기존 계약, 변경 없음): G4 발급·G2 확정. 승인된 API Origin 아래에만 붙는다. 값 표 §5.
export const DEVAI_CONSENT_PATHS = {
  token: '/api/v1/auth/dev-ai/consent/token',
  confirm: '/api/v1/auth/dev-ai/consent/confirm',
} as const;

// refresh 쿠키 이름은 서버가 설정하는 HttpOnly 쿠키라 FE는 읽지 않는다. 문서화용 값이다(DEC-165, 확정).
export const DEVAI_REFRESH_COOKIE_NAME = '__Secure-devai_refresh';

// Access JWT 기대값(작성자 확정안). FE는 토큰을 해석·검증하지 않고 서버 판단만 따른다. 서버·문서와 대조할 때 쓰는 기록이다.
// Owner 확인 전 활성화 금지. Access 수명은 30분(확정, DEC-164)이다.
export const DEVAI_ACCESS_TOKEN_EXPECTATION = {
  iss: 'urn:ranikunlabs:identity:devai',
  aud: 'devai-identity-api',
  lifetimeSeconds: 1800,
} as const;

// 이메일 인증 정책 값의 단일 원본. DEV 값이며 서버 계약(platform-v2-auth-contract §3.10.a·부록 J) 기준이다.
// 서버 응답에는 이 숫자가 없으므로 화면 문구는 이 상수만 읽는다. 서버 값이 바뀌면 여기서만 고친다.
// 대조(platform-services origin/dev, 2026-12-22):
// - codeDigits 6: 서버 DevAiEmailVerificationService.CODE_DIGITS = 6. 일치.
// - attemptLockoutMinutes 15: 서버 attemptLockoutSeconds 기본 900(DevAiAuthProperties). 일치.
// - codeValidMinutes 15, maxAttempts 5, resendWaitSeconds 60: 서버에 코드 기본값이 없는 필수 설정(runbook dev-ai-auth-config.md, codeTtl·maxAttempts·resendCooldown).
//   저장소 안에서 확인되는 값은 테스트 fixture뿐이다(codeTtl 600초, maxAttempts 5, resendCooldown 60). 배포 값은 확인 불가(UNKNOWN). 고치지 않고 보고한다.
export const DEVAI_EMAIL_VERIFICATION = {
  codeDigits: 6,
  codeValidMinutes: 15,
  maxAttempts: 5,
  resendWaitSeconds: 60,
  attemptLockoutMinutes: 15,
} as const;

// 서버 가입 규칙(DevAiSignupService.MIN_PASSWORD_CHARS=8, 본문 상한 72바이트). 화면 검사는 이 값만 쓴다.
export const DEVAI_SIGNUP_RULES = { passwordMinChars: 8, passwordMaxBytes: 72 } as const;

// 서버 정본: platform-services platform-core/identity DevAiLoginId.normalize(origin/dev, 계약 부록 J.5). 이 패턴과 어긋나면 서버 정본을 따른다.
// - 허용: ASCII 영문·숫자·점(.)·밑줄(_)·하이픈(-), 4~32자. 대문자는 서버가 소문자로 바꾸므로 받는다.
// - 첫·끝은 영문·숫자. 구분자(. _ -)는 연속으로 올 수 없다(`ab..cd` 거부).
// - 비 ASCII·공백·기타 기호는 거부한다. 앞뒤 공백은 서버가 trim하지 않으므로 화면이 trim한 값만 보낸다.
// 서버는 signup·email-verification·session/login 모두 이 규칙을 쓴다(확인: DevAiSignupService, DevAiEmailVerificationService, DevAiSessionService).
export const DEVAI_LOGIN_ID_PATTERN = /^(?=.{4,32}$)[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/;

// 요청 1건의 시간 상한과, logout이 진행 중인 refresh를 기다리는 상한(밀리초). 제안값이며 Owner 확정 전이다.
export const DEVAI_AUTH_REQUEST_TIMEOUT_MS = 10_000;
export const DEVAI_AUTH_LOGOUT_REFRESH_WAIT_MS = 3_000;

// 신청·초대 진입(내비게이션·CTA)은 인증 스위치와 무관하게 항상 보인다(2026-12-18 Owner 결정, RPL-446).
// 로그인 입구는 별도로 BetaLayout이 DEVAI_LOGIN_TARGET이 있을 때 추가한다. 라우트·코드·데이터는 그대로 둔다.
export const APPLY_INVITE_ENTRY_VISIBLE: boolean = true;
