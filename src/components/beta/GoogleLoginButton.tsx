import googleLogo from '@/assets/google-g-logo.png';
import { clearGoogleDisconnect } from '@/lib/beta-api/google-disconnect';
import { buildGoogleStartHref, googleLoginAvailable } from '@/lib/beta-api/google-login';
import type { ConsentEntryParse } from '@/lib/beta-api/consent-entry';

interface GoogleLoginButtonProps {
  // 현재 화면 쿼리의 동의 진입 검사 결과. 없으면 웹 로그인 시작이다.
  entry?: ConsentEntryParse;
}

// 로그인·가입 화면이 함께 쓰는 "Google로 계속하기" 버튼. 승인된 API 주소가 없는 빌드이거나 진입값이 잘못됐으면 아무것도 그리지 않는다.
// 신규 회원가입과 기존 회원 로그인은 같은 시작 주소로 처리된다(서버가 구분한다).
// 로고는 Google 공식 버튼 이미지(signin-assets.zip, Light·Pill·@4x)에서 로고 칸만 그대로 잘라 낸 것이다. 직접 그리거나 색을 바꾸지 않는다.
export function GoogleLoginButton({ entry = { kind: 'none' } }: GoogleLoginButtonProps) {
  const href = googleLoginAvailable() ? buildGoogleStartHref(entry) : null;
  if (href === null) return null;
  return (
    // 보통의 로그인이다. 전에 하다 만 연결 해제로 이어지지 않게 표시를 지운다.
    <a className="google-button" href={href} onClick={clearGoogleDisconnect}>
      <img src={googleLogo} alt="" width={20} height={20} />
      Google로 계속하기
    </a>
  );
}
