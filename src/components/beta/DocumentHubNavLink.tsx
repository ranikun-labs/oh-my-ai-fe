import { useSyncExternalStore } from 'react';
import { Link } from 'react-router';

import { DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { devAiAuth } from '@/lib/devai-auth';

// 문서 허브 메뉴. 로그인한 동안에만 보인다. 로그인 상태는 읽기만 하고, 확인하려고 서버를 부르지 않는다.
// 로그인은 메모리에만 있어 새로고침하면 사라지고, 메뉴도 함께 사라진다. 권한 판정이 아니라 표시일 뿐이다.
export function DocumentHubNavLink() {
  const status = useSyncExternalStore(
    devAiAuth.subscribe,
    devAiAuth.getStatus,
    () => 'signed_out' as const,
  );
  return status === 'signed_in' ? (
    <Link className="beta-link" to={DOCUMENT_HUB_PATHS.home}>
      문서 허브
    </Link>
  ) : null;
}
