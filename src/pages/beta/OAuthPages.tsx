import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { CONSENT_SUBMIT_TARGET } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';
import { OAUTH_HOST } from '@/lib/beta-api/disconnect-handoff';
import { isConsentEntry, type ConsentEntry } from '@/lib/beta-api/consent-entry';
import { parseApiOrigin } from '@/lib/beta-api/origin';
import { needsReentry, type ConsentApi, type ConsentFailure } from '@/lib/beta-api/consent';

// 서버가 검증한 연결 요청 정보. 값이 없으면(null) 요청 앱·권한을 보여 주지 않고 허용을 막는다.
// 이 화면은 요청을 스스로 만들거나 추정하지 않는다. 검증된 값은 OAuth 연결 PR에서 여기로 넘긴다.
export interface VerifiedConsentRequest {
  appName: string;
  permissions: readonly string[];
}

export type ConsentDecision = 'allow' | 'deny';

// 서버 동의 API 연결 정보. clientId·interactionUid·bindingHash는 서버가 검증한 값을 그대로 넘긴다.
// Bearer 획득·갱신 경로는 FE에 아직 없어 api 생성 시 주입한다(미확정). 동의 토큰은 이 화면 안에서만 잠깐 쓰고 저장하지 않는다.
export interface ConsentConnection {
  api: ConsentApi;
  // 생략하면 /login 진입 쿼리를 검사해 라우터 state로 넘어온 값을 쓴다. 둘 다 없으면 허용은 비활성이다.
  entry?: ConsentEntry;
}

type ConsentFlow = 'idle' | 'working' | 'sent' | 'denied' | { failure: ConsentFailure };

interface OAuthConsentPageProps {
  request?: VerifiedConsentRequest | null;
  consent?: ConsentConnection | null;
  // OAuth 호스트(미정이면 null). null이면 이동하지 않고 연결 완료도 표시하지 않는다.
  oauthHost?: string | null;
  // 최상위 이동 함수. 테스트에서 바꿔 끼운다.
  navigateTo?: (url: string) => void;
  submitTarget?: string | null;
  submit?: SubmitFn<{ decision: ConsentDecision }>;
}

// `/oauth/consent` 연결 허용 화면. 검증된 요청이 없고 제출 경로가 null이면 아무 요청도 보내지 않는다.
export function OAuthConsentPage({
  request = null,
  consent = null,
  oauthHost = OAUTH_HOST,
  navigateTo = (url: string) => window.location.assign(url),
  submitTarget = CONSENT_SUBMIT_TARGET,
  submit,
}: OAuthConsentPageProps = {}) {
  const { phase, run, ready, busy } = useGatedSubmit<{ decision: ConsentDecision }>(
    submitTarget,
    submit,
  );
  const verified = request !== null;
  const routerState = useLocation().state as { consentEntry?: unknown } | null;
  const stateEntry = isConsentEntry(routerState?.consentEntry) ? routerState.consentEntry : null;
  // 두 출처(prop·router state)에 같은 런타임 검증을 적용한다. 검증을 통과한 값만 쓰며, 이 값은 인증 근거가 아니다.
  const propEntry = isConsentEntry(consent?.entry) ? consent.entry : null;
  const entry = propEntry ?? stateEntry;
  const [flow, setFlow] = useState<ConsentFlow>('idle');
  const flowInFlight = useRef(false);
  // 연결 정보가 있으면 허용은 서버 동의 API 경로로만 보낸다. 대상이 null이면 준비 중으로 남는다.
  const consentReady =
    consent !== null &&
    entry !== null &&
    consent.api.isConfirmAvailable() &&
    consent.api.isTokenAvailable();
  const flowDone =
    flow === 'sent' ||
    flow === 'denied' ||
    (typeof flow === 'object' && needsReentry(flow.failure));
  // 어떤 허용 경로든 서버 검증 request와 유효한 entry가 모두 있어야 한다.
  const allowReady = entry !== null && (consent !== null ? consentReady : ready);
  const allowEnabled =
    verified && allowReady && !busy && flow !== 'working' && !(consent !== null && flowDone);

  // nonce는 최상위 이동 URL에만 쓰고 저장·로그·화면에 남기지 않는다. 호스트가 없거나 형식이 틀리면 이동하지 않고 완료도 표시하지 않는다.
  function finishWithNonce(nonce: string): ConsentFlow {
    const host = parseApiOrigin(oauthHost);
    if (host === null) return { failure: 'failed' };
    const url = new URL('/oauth/login/callback', host);
    url.searchParams.set('nonce', nonce);
    navigateTo(url.toString());
    return 'sent';
  }

  // 토큰 발급 -> 확인 1회. 토큰은 지역 변수로만 두고 어떤 실패에서도 다시 보내지 않는다.
  async function allowViaConsentApi(conn: ConsentConnection, ids: ConsentEntry) {
    if (flowInFlight.current) return;
    flowInFlight.current = true;
    setFlow('working');
    try {
      const ref = { clientId: ids.clientId, interactionUid: ids.interactionUid };
      // 토큰 발급과 확인은 api.allow 안에서만 이어지고, 토큰은 이 화면으로 나오지 않는다.
      const result = await conn.api.allow(ref, ids.bindingHash);
      setFlow(
        result.kind === 'confirmed'
          ? finishWithNonce(result.nonce)
          : { failure: result.kind === 'error' ? result.reason : 'failed' },
      );
    } catch {
      setFlow({ failure: 'lost' });
    } finally {
      flowInFlight.current = false;
    }
  }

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
        <h1 id="consent-title" className="beta-h2">
          연결 허용 요청
        </h1>

        {verified ? (
          <dl className="beta-kv">
            <dt>요청 앱</dt>
            <dd>{request.appName}</dd>
          </dl>
        ) : (
          <div className="beta-alert beta-alert-warn" role="status">
            <p>
              <strong>요청 정보를 확인할 수 없어요</strong>
            </p>
            <p>요청 앱과 권한이 확인되기 전에는 허용할 수 없어요.</p>
          </div>
        )}

        {/* 허용 범위와 허용하지 않는 범위를 나눠 보인다. 검증 전에는 권한 목록을 만들지 않는다. */}
        <div className="beta-scope-grid">
          <section className="beta-scope-block" aria-labelledby="consent-allow-title">
            <h2 id="consent-allow-title" className="beta-h3">
              허용하면 주는 범위
            </h2>
            {verified ? (
              request.permissions.length > 0 ? (
                <ul className="beta-list">
                  {request.permissions.map((permission) => (
                    <li key={permission}>{permission}</li>
                  ))}
                </ul>
              ) : (
                <p className="beta-note">요청된 권한이 없어요.</p>
              )
            ) : (
              <p className="beta-note">요청 권한을 확인할 수 없어 표시하지 않아요.</p>
            )}
          </section>
          <section className="beta-scope-block" aria-labelledby="consent-deny-title">
            <h2 id="consent-deny-title" className="beta-h3">
              허용해도 주지 않는 범위
            </h2>
            <ul className="beta-list">
              <li>요청에 없는 권한은 포함되지 않아요.</li>
              <li>
                Dev AI 도구는 안내만 돌려줘요. 코드 수정·명령 실행은 연결한 AI가 하고, 이 허용으로
                생기지 않아요.
              </li>
            </ul>
          </section>
        </div>

        <div className="beta-row">
          <button
            type="button"
            className="beta-btn beta-btn-primary"
            disabled={!allowEnabled}
            aria-describedby="consent-note"
            onClick={() => {
              if (!verified || entry === null) return;
              if (consent !== null) void allowViaConsentApi(consent, entry);
              else void run({ decision: 'allow' });
            }}
          >
            {allowReady ? '허용하기' : '허용하기 · 준비 중'}
          </button>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            disabled={
              consent !== null
                ? !verified || busy || flow === 'working' || flow === 'denied' || flow === 'sent'
                : !verified || !ready || busy
            }
            onClick={() => (consent !== null ? setFlow('denied') : void run({ decision: 'deny' }))}
          >
            {consent !== null || ready ? '거부하기' : '거부하기 · 준비 중'}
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
        {flow === 'working' ? (
          <p className="beta-note" role="status">
            처리 중이에요. 잠시만 기다려 주세요.
          </p>
        ) : null}
        {flow === 'sent' ? (
          <p className="beta-note" role="status">
            허용 확인을 마쳤어요. 연결을 이어가는 화면으로 이동하고 있어요.
          </p>
        ) : null}
        {flow === 'denied' ? (
          <p className="beta-alert beta-alert-warn" role="status">
            허용하지 않기로 했어요. 이 화면에서는 서버에 요청을 보내지 않아요. 이미 진행 중인 연결이
            있는지는 여기서 확인할 수 없어요. AI 앱으로 돌아가 필요하면 연결을 다시 시작해 주세요.
          </p>
        ) : null}
        {typeof flow === 'object' ? <ConsentFailureNotice failure={flow.failure} /> : null}
      </section>
      <p className="beta-note" role="status">
        아직 연결 준비 중이에요. 연결이 열리면 이 화면에서 허용할 수 있어요.
      </p>
    </div>
  );
}

// 실패 안내. 승인·권한 여부는 서버 응답에 따른 안내만 하고 FE가 판단하지 않는다.
// 재진입이 필요한 실패는 같은 요청을 다시 보내지 않고, 연결 안내에서 새로 시작하도록 안내한다.
function ConsentFailureNotice({ failure }: { failure: ConsentFailure }) {
  if (failure === 'not_granted') return <AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" />;
  if (failure === 'approval_pending') return <AuthStatusGuidance kind="approval_pending" />;
  if (needsReentry(failure)) {
    return (
      <div className="beta-alert beta-alert-warn" role="alert">
        <p>
          <strong>허용 요청을 끝내지 못했어요</strong>
        </p>
        <p>같은 요청은 다시 보내지 않아요. 연결 안내로 돌아가 AI 연결을 새로 시작해 주세요.</p>
      </div>
    );
  }
  if (failure === 'server_busy') return <AuthStatusGuidance kind="error" />;
  return (
    <p className="beta-alert beta-alert-danger" role="alert">
      요청을 처리하지 못했어요. 연결 안내에서 다시 시작해 주세요.
    </p>
  );
}
