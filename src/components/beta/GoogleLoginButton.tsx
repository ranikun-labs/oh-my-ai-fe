import { buildGoogleStartHref } from '@/lib/beta-api/google-login';
import type { ConsentEntryParse } from '@/lib/beta-api/consent-entry';

interface GoogleLoginButtonProps {
  // 현재 화면 쿼리의 동의 진입 검사 결과. 없으면 웹 로그인 시작이다.
  entry?: ConsentEntryParse;
}

// 로그인·가입 화면이 함께 쓰는 "Google로 계속하기" 버튼. 기능이 꺼져 있거나 진입값이 잘못됐으면 아무것도 그리지 않는다.
// 신규 회원가입과 기존 회원 로그인은 같은 시작 주소로 처리된다(서버가 구분한다).
export function GoogleLoginButton({ entry = { kind: 'none' } }: GoogleLoginButtonProps) {
  const href = buildGoogleStartHref(entry);
  if (href === null) return null;
  return (
    <a className="beta-btn beta-btn-second beta-google-login" href={href}>
      Google로 계속하기
    </a>
  );
}
