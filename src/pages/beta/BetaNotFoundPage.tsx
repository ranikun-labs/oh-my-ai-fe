import { Link } from 'react-router';

import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 제품에 없는 주소 안내. 예전 Starter 주소(/:locale, /app/*)도 여기로 온다. 인증·권한 판정과는 무관하다.
export function BetaNotFoundPage() {
  return (
    <section className="beta-section" aria-labelledby="not-found-title">
      <h1 id="not-found-title" className="beta-h2">
        페이지를 찾을 수 없어요
      </h1>
      <p>주소가 바뀌었거나 잘못 입력됐을 수 있어요.</p>
      <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.landing}>
        처음 화면으로
      </Link>
    </section>
  );
}
