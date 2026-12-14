import { Link } from 'react-router';

import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 첫 연결까지의 6단계 여정. 현재 화면이 어느 단계인지 보여준다. 단계 이름은 사용자가 이해하는 말로 쓴다.
export const JOURNEY_STEPS = [
  { step: 1, label: '소개', to: BETA_ROUTE_PATHS.landing },
  { step: 2, label: '베타 신청·초대', to: BETA_ROUTE_PATHS.beta },
  { step: 3, label: '가입·로그인', to: BETA_ROUTE_PATHS.login },
  { step: 4, label: 'Claude 연결 안내', to: BETA_ROUTE_PATHS.connect },
  { step: 5, label: '권한 허용', to: BETA_ROUTE_PATHS.oauthConsent },
  { step: 6, label: '연결 확인·첫 사용', to: BETA_ROUTE_PATHS.connect },
] as const;

export function JourneyStepper({ current }: { current: 1 | 2 | 3 | 4 | 5 | 6 }) {
  const currentStep = JOURNEY_STEPS.find((item) => item.step === current);
  return (
    <nav aria-label="첫 연결까지의 단계" className="beta-journey">
      <p className="beta-note">
        {current}/6 · {currentStep?.label}
      </p>
      <ol className="beta-journey-list">
        {JOURNEY_STEPS.map((item) => (
          <li
            key={item.step}
            className={
              item.step === current ? 'beta-journey-item beta-journey-current' : 'beta-journey-item'
            }
            aria-current={item.step === current ? 'step' : undefined}
          >
            <span className="beta-journey-num" aria-hidden="true">
              {item.step}
            </span>
            {item.label}
          </li>
        ))}
      </ol>
      <Link className="beta-sr-only" to={BETA_ROUTE_PATHS.landing}>
        처음 화면으로
      </Link>
    </nav>
  );
}
