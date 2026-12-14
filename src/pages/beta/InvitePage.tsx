import { useEffect, useState } from 'react';
import { Link } from 'react-router';

import { BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { setReferrerPolicy } from '@/lib/referrer-policy';
import { betaApi, SHARED_IDENTITY_AUTH_URL } from '@/lib/beta-api';
import { acceptedView, acceptFailureCopy, type AcceptedView } from '@/lib/beta-api/screens';
import type { AcceptResult } from '@/lib/beta-api/client';
import {
  inviteRequestHold,
  inviteStoreBlock,
  isAcceptReady,
  parseInviteHash,
  readInviteToken,
  resolveInviteState,
  storeInviteToken,
} from '@/pages/beta/inviteState';

// `/invite#t=<token>` 초대 확인. 상태는 유효·무효 두 가지뿐이다(판정은 inviteState.ts).
// 진입하면 토큰을 주소창에서 지우고 sessionStorage로 옮긴다. 새로고침해도 거기서 다시 읽는다.
// 확인(POST, 본문 {token}, 상태를 바꾸지 않음)과 수락(POST 1회 소비)은 별도 동작이다. 수락은 API가 열리기 전까지 비활성이다.
// 예전 주소 `/invite/:token`은 제거했다(발급 이력 0건 확인). 그 경로는 404로 보내고 토큰을 읽지 않는다.
// TODO(API 연결 Slice 필수 수용 조건): 초대 응답을 처리할 때는 요청에 쓴 토큰의 해시가
// 지금 sessionStorage에 저장된 토큰과 같을 때만 종결한다. 다르면 응답을 버린다.
export function InvitePage() {
  // 첫 렌더에서 토큰 보관 여부를 정한다(URL·sessionStorage 읽기만 한다). 쓰기는 아래 effect에서 한다.
  // 해시 토큰이면 저장할 수 있는지로 판단한다. 종결된 토큰은 "링크를 쓸 수 없습니다"로 간다.
  // 기록 상한이나 저장소 실패로 저장할 수 없으면 "새 탭에서 다시 열어 주세요"로 보낸다.
  // unknown: 진행 중이던 요청의 결과를 모르는 상태(새로고침·깨진 기록 포함). 자동으로 풀지 않는다.
  // 해시 토큰은 여기서 저장까지 한다(같은 토큰을 다시 쓰는 것은 멱등이라 StrictMode 재실행에도 안전하다).
  // 저장이 실패하면 "저장 확인 전 안내"가 아니라 차단 안내로 간다(R-03).
  const [entry] = useState<{ present: boolean; blocked: boolean; unknown: boolean }>(() => {
    const hashToken = parseInviteHash(window.location.hash);
    if (hashToken === null) {
      const stored = readInviteToken();
      return {
        present: stored !== null,
        blocked: false,
        unknown: stored !== null && inviteRequestHold(stored) === 'unknown',
      };
    }
    const block = inviteStoreBlock(hashToken);
    if (block === null) {
      if (!storeInviteToken(hashToken)) return { present: false, blocked: true, unknown: false };
      return { present: true, blocked: false, unknown: inviteRequestHold(hashToken) === 'unknown' };
    }
    return {
      present: false,
      blocked: block === 'unavailable',
      unknown: inviteRequestHold(hashToken) === 'unknown',
    };
  });
  const tokenPresent = entry.present;

  // 이 화면에서만 Referrer를 보내지 않는다.
  useEffect(() => setReferrerPolicy('no-referrer'), []);

  useEffect(() => {
    const incoming = parseInviteHash(window.location.hash);
    if (
      incoming !== null ||
      window.location.pathname !== BETA_ROUTE_PATHS.inviteHome ||
      window.location.hash
    ) {
      window.history.replaceState(null, '', BETA_ROUTE_PATHS.inviteHome);
    }
  }, []);

  const state = resolveInviteState(tokenPresent);
  // 유효 문구와 수락 버튼은 같은 조건으로만 켜진다.
  const acceptReady = isAcceptReady(state, BETA_PUBLIC_API_ENABLED);
  // 수락 결과. 성공은 서버가 accepted를 돌려준 때만이다. 실패는 '무효' 문구 하나로 보여 준다.
  const [accept, setAccept] = useState<AcceptResult | null>(null);
  const [next, setNext] = useState<AcceptedView | null>(null);
  async function handleAccept() {
    const token = readInviteToken();
    if (!acceptReady || !token) return;
    const outcome = await betaApi.acceptInvite(token);
    setAccept(outcome);
    if (outcome.kind === 'accepted') setNext(acceptedView(SHARED_IDENTITY_AUTH_URL));
  }

  return (
    <div className="beta-section">
      <JourneyStepper current={2} />
      <section aria-labelledby="invite-title" className="beta-panel">
        <p className="beta-state">
          <strong>현재 상태: 초대 확인 전</strong>
          다음 행동: 링크가 유효한지 확인한 뒤 수락 버튼을 눌러요.
        </p>
        <span className="beta-pill">초대 확인</span>
        <h1 id="invite-title" className="beta-h2">
          초대 링크 확인
        </h1>
        <p className="beta-lead">
          이 화면을 여는 것만으로는 초대가 사용되지 않아요. 초대 상태를 확인하기만 해요.
        </p>
        {entry.unknown ? (
          <div className="beta-alert beta-alert-danger" role="status">
            <p>
              <strong>처리 상태를 확인할 수 없어요.</strong>
            </p>
            <p>이 링크로는 다시 요청하지 않아요. 문의 채널로 알려 주세요.</p>
          </div>
        ) : entry.blocked ? (
          <div className="beta-alert beta-alert-danger" role="status">
            <p>
              <strong>이 링크는 이 탭에서 열 수 없어요.</strong>
            </p>
            <p>새 탭에서 다시 열어 주세요.</p>
          </div>
        ) : state === 'invalid' ? (
          <div className="beta-alert beta-alert-danger" role="status">
            <p>
              <strong>링크를 쓸 수 없습니다.</strong>
            </p>
            <p>링크가 잘렸거나 이미 사용됐거나 기간이 지났을 수 있어요. 문의 채널로 알려 주세요.</p>
          </div>
        ) : acceptReady ? (
          <p className="beta-alert" role="status">
            유효한 초대예요. 아래에서 수락할 수 있어요.
          </p>
        ) : (
          <p className="beta-alert beta-alert-warn" role="status">
            초대 확인이 아직 열리지 않아서 이 초대가 유효한지 지금은 알 수 없어요.
          </p>
        )}
      </section>

      <section aria-labelledby="accept-title" className="beta-panel">
        <h2 id="accept-title" className="beta-h3">
          수락
        </h2>
        <p>
          수락 버튼을 누르면 초대가 1회 사용돼요. 그 뒤 가입·로그인 화면으로 이어져요. 한 번
          수락하면 같은 링크로는 다시 들어갈 수 없어요.
        </p>
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          disabled={!acceptReady}
          aria-describedby="accept-note"
          onClick={handleAccept}
        >
          {acceptReady ? '초대 수락' : '초대 수락 · 준비 중'}
        </button>
        {accept?.kind === 'failed' ? (
          <p className="beta-alert beta-alert-danger" role="status">
            {acceptFailureCopy()}
          </p>
        ) : null}

        {next?.kind === 'go' ? (
          <a className="beta-btn beta-btn-primary" href={next.href}>
            가입 화면으로 이동
          </a>
        ) : next?.kind === 'preparing' ? (
          <p className="beta-note" role="status">
            가입 화면 주소는 준비 중이에요.
          </p>
        ) : null}
        <p id="accept-note" className="beta-note">
          수락 기능이 열리면 활성화돼요. 지금은 아무 요청도 보내지 않아요.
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
