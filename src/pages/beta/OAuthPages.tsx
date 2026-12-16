import { Link } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { CONSENT_SUBMIT_TARGET } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';

// 서버가 검증한 연결 요청 정보. 값이 없으면(null) 요청 앱·권한을 보여 주지 않고 허용을 막는다.
// 이 화면은 요청을 스스로 만들거나 추정하지 않는다. 검증된 값은 OAuth 연결 PR에서 여기로 넘긴다.
export interface VerifiedConsentRequest {
  appName: string;
  permissions: readonly string[];
}

export type ConsentDecision = 'allow' | 'deny';

interface OAuthConsentPageProps {
  request?: VerifiedConsentRequest | null;
  submitTarget?: string | null;
  submit?: SubmitFn<{ decision: ConsentDecision }>;
}

// `/oauth/consent` 연결 허용 화면. 검증된 요청이 없고 제출 경로가 null이면 아무 요청도 보내지 않는다.
export function OAuthConsentPage({
  request = null,
  submitTarget = CONSENT_SUBMIT_TARGET,
  submit,
}: OAuthConsentPageProps = {}) {
  const { phase, run, ready, busy } = useGatedSubmit<{ decision: ConsentDecision }>(
    submitTarget,
    submit,
  );
  const verified = request !== null;
  const allowEnabled = verified && ready && !busy;

  return (
    <div className="beta-section">
      <JourneyStepper current={5} />
      <section aria-labelledby="consent-title" className="beta-panel">
        <p className="beta-state">
          <strong>
            현재 상태: {verified ? '요청 정보 확인됨' : '요청 정보를 확인할 수 없어요'}
          </strong>
          다음 행동:{' '}
          {verified
            ? '요청 내용을 확인하고 허용할지 정해요.'
            : '연결 안내로 돌아가 AI 연결을 다시 시작해 주세요.'}
        </p>
        <span className="beta-pill">연결 허용</span>
        <h1 id="consent-title" className="beta-h2">
          연결 허용 요청
        </h1>

        {verified ? (
          <dl className="beta-kv">
            <dt>요청 앱</dt>
            <dd>{request.appName}</dd>
            <dt>요청 권한</dt>
            <dd>{request.permissions.length > 0 ? request.permissions.join(', ') : '없음'}</dd>
          </dl>
        ) : (
          <div className="beta-alert beta-alert-warn" role="status">
            <p>
              <strong>요청 정보를 확인할 수 없어요</strong>
            </p>
            <p>요청 앱과 권한이 확인되기 전에는 허용할 수 없어요.</p>
          </div>
        )}

        <div className="beta-row">
          <button
            type="button"
            className="beta-btn beta-btn-primary"
            disabled={!allowEnabled}
            aria-describedby="consent-note"
            onClick={() => void run({ decision: 'allow' })}
          >
            {ready ? '허용하기' : '허용하기 · 준비 중'}
          </button>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            disabled={!verified || !ready || busy}
            onClick={() => void run({ decision: 'deny' })}
          >
            {ready ? '거부하기' : '거부하기 · 준비 중'}
          </button>
          <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
            나중에 해제하는 방법 보기
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            취소하고 연결 안내로 돌아가기
          </Link>
        </div>
        <p id="consent-note" className="beta-note">
          {verified
            ? '허용하면 이 요청 앱이 위 권한을 쓰게 돼요.'
            : '요청 정보가 확인되기 전에는 허용 버튼이 켜지지 않아요.'}
        </p>

        {phase === 'submitting' ? (
          <p className="beta-note" role="status">
            처리 중이에요. 잠시만 기다려 주세요.
          </p>
        ) : null}
        {phase === 'failed' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            요청을 처리하지 못했어요. 연결 안내에서 다시 시작해 주세요.
          </p>
        ) : null}
        {phase === 'expired' ? <AuthStatusGuidance kind="session_expired" /> : null}
        {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
      </section>
      <ServiceErrorGuidance kind="unavailable" />
    </div>
  );
}
