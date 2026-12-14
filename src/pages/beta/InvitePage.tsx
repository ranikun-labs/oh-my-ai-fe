import { useEffect } from 'react';
import { Link, useParams } from 'react-router';

import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/invite/:token` 초대 확인. 상태는 유효·무효 두 가지뿐이다.
// 토큰은 화면에 표시하거나 로그에 남기지 않는다. 진입 즉시 주소창에서 토큰을 지운다.
// 확인(GET)과 수락(POST 1회 소비)은 별도 동작이다. 수락 버튼은 API가 열릴 때까지 비활성이다.
export type InviteState = 'valid' | 'invalid';

// 토큰이 없으면 무효다. 토큰이 있으면 확인 API(BETA_API_ENDPOINTS.inviteCheckPath) 연결 전이라 확인 불가(null)다.
export function resolveInviteState(token: string | undefined): InviteState | null {
  if (!token) return 'invalid';
  return null;
}

export function InvitePage() {
  const { token } = useParams();
  const state = resolveInviteState(token);

  useEffect(() => {
    if (token !== undefined) {
      window.history.replaceState(null, '', BETA_ROUTE_PATHS.inviteHome);
    }
  }, [token]);

  return (
    <div className="beta-section">
      <section aria-labelledby="invite-title" className="beta-panel">
        <span className="beta-pill">초대 확인</span>
        <h1 id="invite-title" className="beta-h2">
          초대 링크 확인
        </h1>
        <p className="beta-lead">
          이 화면을 여는 것만으로는 초대가 사용되지 않아요. 초대 상태를 확인하기만 해요.
        </p>
        {state === 'invalid' ? (
          <div className="beta-alert beta-alert-danger" role="status">
            <p>
              <strong>링크를 쓸 수 없습니다.</strong>
            </p>
            <p>링크가 잘렸거나 이미 사용됐거나 기간이 지났을 수 있어요. 문의 채널로 알려 주세요.</p>
          </div>
        ) : state === 'valid' ? (
          <p className="beta-alert" role="status">
            유효한 초대예요. 아래에서 수락할 수 있어요.
          </p>
        ) : (
          <p className="beta-alert beta-alert-warn" role="status">
            초대 확인 API가 아직 연결되지 않아서 이 초대가 유효한지 지금은 알 수 없어요.
          </p>
        )}
      </section>

      <section aria-labelledby="accept-title" className="beta-panel">
        <h2 id="accept-title" className="beta-h3">
          수락
        </h2>
        <p>
          수락 버튼을 누르면 수락 요청(POST)을 한 번 보내 초대를 1회 사용해요. 그 뒤 기존 Shared
          Identity 가입·로그인 화면으로 이어져요. 한 번 수락하면 같은 링크로는 다시 들어갈 수
          없어요.
        </p>
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          disabled
          aria-describedby="accept-note"
        >
          초대 수락 · 준비 중
        </button>
        <p id="accept-note" className="beta-note">
          수락 API가 열리면 활성화돼요. 지금은 아무 요청도 보내지 않아요.
        </p>
      </section>

      <section aria-labelledby="existing-title" className="beta-panel">
        <h2 id="existing-title" className="beta-h3">
          이미 가입하셨나요?
        </h2>
        <p>이미 가입한 계정이 있다면 초대 없이 로그인 화면에서 로그인하세요.</p>
        <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
          로그인 화면으로 이동
        </Link>
      </section>
    </div>
  );
}
