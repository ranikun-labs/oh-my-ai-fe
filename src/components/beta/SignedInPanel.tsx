import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS, buildConnectSectionPath } from '@/constants/routes';
import { canLogOut, logOut, signedInAccount } from '@/lib/beta-api/signed-in';

const TITLE_ID = 'signed-in-title';

// 로그인된 사람에게 보이는 화면. 아이디 로그인, Google 로그인, Google 가입이 끝났을 때와 로그인한 채 `/login`을 열었을 때 함께 쓴다.
export function SignedInPanel({
  account,
  settings = false,
}: {
  account?: string;
  settings?: boolean;
}) {
  // 로그아웃을 누르면 클라이언트가 계정을 잊는다. 처음 값을 그대로 보인다.
  const [shownAccount] = useState(() => account ?? signedInAccount());
  const [state, setState] = useState<'idle' | 'working' | 'failed' | 'done'>('idle');
  const [limited, setLimited] = useState<string | null>(null);
  // 직전 시도가 실패했는지. 다시 누르는 중에도 결과가 나올 때까지 실패 제목을 유지한다.
  const [failedBefore, setFailedBefore] = useState(false);
  const inFlight = useRef(false);

  // 입력칸이나 누른 버튼이 사라지므로 바뀐 제목으로 포커스를 옮긴다.
  const signedOut = state === 'done';
  useEffect(() => {
    document.getElementById(TITLE_ID)?.focus({ preventScroll: true });
  }, [signedOut]);

  async function handleLogOut() {
    if (inFlight.current) return;
    inFlight.current = true;
    setState('working');
    const result = await logOut();
    inFlight.current = false;
    setLimited(result.ok ? null : result.limited);
    setFailedBefore(!result.ok);
    setState(result.ok ? 'done' : 'failed');
  }

  if (signedOut) {
    return (
      <AuthFrame
        titleId={TITLE_ID}
        titleFocusable
        title="로그아웃했어요"
        lead="이 브라우저에서 로그아웃했어요."
        leadRole="status"
      >
        <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.login}>
          다시 로그인
        </Link>
        <ConnectionNote />
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      titleId={TITLE_ID}
      titleFocusable
      title={
        state === 'failed' || (state === 'working' && failedBefore)
          ? '로그아웃하지 못했어요'
          : settings
            ? '설정'
            : '로그인했어요'
      }
      lead={
        settings
          ? shownAccount === null
            ? '계정과 연결을 관리해요.'
            : `${shownAccount} 계정이에요. 계정과 연결을 관리해요.`
          : shownAccount === null
            ? 'Claude에 연결하면 Dev AI를 쓸 수 있어요.'
            : `${shownAccount} 계정이에요. Claude에 연결하면 Dev AI를 쓸 수 있어요.`
      }
      leadRole="status"
    >
      {!settings && DOCUMENT_HUB_OPEN && state === 'idle' ? (
        <Link className="beta-btn beta-btn-primary" to={DOCUMENT_HUB_PATHS.home}>
          문서 허브 열기
        </Link>
      ) : null}
      <Link
        className={
          settings || (DOCUMENT_HUB_OPEN && state === 'idle')
            ? 'beta-btn beta-btn-second'
            : 'beta-btn beta-btn-primary'
        }
        to={BETA_ROUTE_PATHS.connect}
      >
        Claude에 연결하기
      </Link>
      <p className="auth-center">연결할 때는 안전을 위해 Dev AI에 한 번 더 로그인해요.</p>
      <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.guide}>
        사용 가이드 보기
      </Link>
      {canLogOut ? (
        <>
          <button
            type="button"
            className="beta-btn"
            disabled={state === 'working'}
            aria-busy={state === 'working' || undefined}
            onClick={() => void handleLogOut()}
          >
            {state === 'working' ? '로그아웃하는 중' : '로그아웃'}
          </button>
          {state === 'failed' ? (
            <p className="beta-alert beta-alert-danger" role="alert">
              로그아웃하지 못했어요. 아직 로그인돼 있을 수 있어요.{' '}
              {limited ?? '로그아웃을 다시 눌러 주세요.'}
            </p>
          ) : null}
          <ConnectionNote />
        </>
      ) : null}
      {/* 바닥글이 없는 화면에서도 처리방침·약관·문의에 갈 수 있게 한다(RPL-633). 문의 주소는 바닥글과 같은 값·문구다. */}
      <p className="auth-center">
        <Link className="beta-link" to={BETA_ROUTE_PATHS.privacy}>
          개인정보 처리방침
        </Link>{' '}
        ·{' '}
        <Link className="beta-link" to={BETA_ROUTE_PATHS.terms}>
          이용약관
        </Link>
      </p>
      <p className="auth-center">문의 {PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</p>
    </AuthFrame>
  );
}

// 로그아웃은 이 브라우저의 로그인만 끝낸다. AI 연결 해제는 따로다(인증 계약 부록 J.2).
function ConnectionNote() {
  return (
    <p className="auth-center">
      로그아웃해도 연결된 Claude는 끊기지 않아요.
      <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
        연결 해제 방법 보기
      </Link>
    </p>
  );
}
