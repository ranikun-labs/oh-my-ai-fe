import { Link } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 승인된 API 주소가 없는 빌드(로컬·미리보기)의 가입 화면. 보낼 수 없는 개인정보를 적게 하지 않도록 입력칸을 두지 않는다.
export function SignupClosedPage() {
  return (
    <AuthFrame
      titleId="signup-title"
      title="계정 만들기"
      lead="가입은 준비 중이에요. 지금은 새 계정을 만들 수 없어요."
    >
      <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
        사용 가이드 보기
      </Link>
    </AuthFrame>
  );
}
