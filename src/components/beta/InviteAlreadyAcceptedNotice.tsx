import { Link } from 'react-router';

import { LOGIN_AVAILABILITY } from '@/constants/availability';
import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { SERVICE_OPEN } from '@/constants/service-open';

// 재시도 후 무효 응답일 때 보여주는 안내. 계정이 있는지 없는지는 드러내지 않는다.
// 로그인 버튼은 연결 주소가 정해지고 로그인이 열린 뒤에만 켜진다.
export function InviteAlreadyAcceptedNotice() {
  const loginUrl =
    LOGIN_AVAILABILITY === 'available' ? BETA_API_ENDPOINTS.sharedIdentityAuthUrl : null;
  return (
    <section aria-labelledby="already-title" className="beta-panel">
      <div className="beta-alert beta-alert-warn" role="status">
        <p>
          <strong id="already-title">이미 수락됐을 수 있습니다.</strong>
        </p>
        <p>이미 수락한 링크는 다시 쓸 수 없어요. 로그인해서 이용 상태를 확인해 주세요.</p>
      </div>
      {loginUrl ? (
        <a className="beta-btn beta-btn-primary" href={loginUrl} rel="noopener noreferrer">
          로그인
        </a>
      ) : (
        <button type="button" className="beta-btn beta-btn-primary" disabled>
          로그인 · 준비 중
        </button>
      )}
      <p className="beta-note">로그인이 안 되면 문의해 주세요.</p>
      {SERVICE_OPEN ? (
        <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
          가입 화면으로 이동
        </Link>
      ) : null}
    </section>
  );
}
