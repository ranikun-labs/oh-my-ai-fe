import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';
import { devAiAuth } from '@/lib/devai-auth';

type Outcome =
  'checking' | 'signed_in' | 'email_in_use' | 'not_granted' | 'error' | 'invalid' | 'unavailable';

// 복구 요청 없이 끝나는 경우(꺼짐, 실패 코드, 잘못된 쿼리)를 먼저 가린다. null이면 복구를 해야 한다.
function syncOutcome(search: string, available: boolean): Outcome | null {
  if (!available) return 'unavailable';
  const params = new URLSearchParams(search);
  const code = params.get('error');
  if (code !== null) {
    if (code === 'email_in_use') return 'email_in_use';
    if (code === 'not_granted') return 'not_granted';
    return 'error';
  }
  const rest = params.toString();
  return parseConsentEntry(rest === '' ? '' : `?${rest}`).kind === 'invalid' ? 'invalid' : null;
}

interface GoogleLoginCompletePageProps {
  // 서버 refresh 쿠키로 Access를 받는다. 테스트에서 바꿔 끼운다.
  restore?: () => Promise<boolean>;
  // 기능 켜짐 여부. 꺼져 있으면 복구 요청을 보내지 않는다.
  available?: boolean;
}

// 서버가 Google 인증을 마치고 302로 돌려보내는 완료 화면(`/login/google/complete`). RPL-557.
// 쿼리는 동의 진입값(성공) 또는 error 코드(실패)만 온다. error 값은 고정 문구로만 바꿔 보여 준다(원문을 그대로 쓰지 않는다).
// 성공하면 Access는 메모리에만 두고, 동의 진입값이 있으면 기존 동의 화면으로, 없으면 로그인 완료 안내를 보인다.
export function GoogleLoginCompletePage({
  restore = () => devAiAuth.restoreSession(),
  available = googleLoginAvailable(),
}: GoogleLoginCompletePageProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  // 동기 판정은 첫 렌더에서 정하고, 복구 결과만 비동기로 바꾼다.
  const [outcome, setOutcome] = useState<Outcome>(
    () => syncOutcome(location.search, available) ?? 'checking',
  );
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (outcome !== 'checking') return;
    const rest = new URLSearchParams(location.search).toString();
    const parsed = parseConsentEntry(rest === '' ? '' : `?${rest}`);
    restore().then(
      (ok) => {
        if (!ok) {
          setOutcome('error');
          return;
        }
        if (parsed.kind === 'ok') {
          void navigate(BETA_ROUTE_PATHS.oauthConsent, {
            replace: true,
            state: { consentEntry: parsed.entry },
          });
          return;
        }
        setOutcome('signed_in');
      },
      () => setOutcome('error'),
    );
    // 완료 쿼리는 마운트 시 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="beta-section">
      <section aria-labelledby="google-complete-title" className="beta-panel">
        <span className="beta-pill">계정</span>
        <h1 id="google-complete-title" className="beta-page-title">
          Google 로그인
        </h1>

        {outcome === 'checking' ? (
          <p className="beta-note" role="status">
            로그인을 확인하고 있어요. 잠시만 기다려 주세요.
          </p>
        ) : null}
        {outcome === 'signed_in' ? (
          <p className="beta-note" role="status">
            로그인했어요. 연결을 이어가려면 AI 앱에서 연결을 처음부터 다시 시작해 주세요.
          </p>
        ) : null}
        {outcome === 'email_in_use' ? (
          <div className="beta-alert beta-alert-warn" role="alert">
            <p>
              <strong>이미 가입된 계정이 있습니다</strong>
            </p>
            <p>
              기존 방법으로 로그인하세요.{' '}
              <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
                로그인 화면으로
              </Link>
            </p>
          </div>
        ) : null}
        {outcome === 'not_granted' ? (
          <div>
            <AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" />
            <p className="beta-note">
              <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                이메일로 회원가입
              </Link>
            </p>
          </div>
        ) : null}
        {outcome === 'error' ? (
          // 취소·만료·가입 닫힘·지원하지 않는 이메일·서버 장애가 모두 여기로 온다. 원인을 단정하지 않는다.
          <div className="beta-alert beta-alert-danger" role="alert">
            <p>
              <strong>Google 로그인을 마치지 못했어요</strong>
            </p>
            <p>
              로그인 화면에서 다시 시도해 주세요. 계속 안 되면 지금 새 가입을 받지 않거나, 지원하지
              않는 이메일이거나, 일시적인 문제일 수 있어요.
            </p>
            <p>AI 앱에서 연결하던 중이었다면 AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
            <div className="beta-row">
              <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
                로그인 화면으로
              </Link>
              <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                이메일로 회원가입
              </Link>
            </div>
          </div>
        ) : null}
        {outcome === 'invalid' ? (
          <div className="beta-alert beta-alert-warn" role="alert">
            <p>
              <strong>연결 요청 정보가 올바르지 않아요</strong>
            </p>
            <p>AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
          </div>
        ) : null}
        {outcome === 'unavailable' ? (
          <p className="beta-note" role="status">
            Google 로그인은 아직 열리지 않았어요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인 화면으로
            </Link>
          </p>
        ) : null}
      </section>
    </div>
  );
}
