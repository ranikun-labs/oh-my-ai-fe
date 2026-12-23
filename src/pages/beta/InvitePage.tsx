import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { AuthFrame } from '@/components/beta/AuthFrame';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { setReferrerPolicy } from '@/lib/referrer-policy';
import { betaApi, SHARED_IDENTITY_AUTH_URL } from '@/lib/beta-api';
import { acceptedView, type AcceptedView } from '@/lib/beta-api/screens';
import type { AcceptResult, ConfirmResult } from '@/lib/beta-api/client';
import type { InviteResponse, InviteState, InviteView, OpPhase } from '@/pages/beta/inviteState';
import {
  inviteConfirmedValid,
  inviteOpPhase,
  inviteRequestHold,
  inviteStoreBlock,
  isAcceptReady,
  applySettlementForRequest,
  beginInviteAttempt,
  canSendInviteToken,
  parseInviteHash,
  readInviteToken,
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
      window.location.hash !== '' ||
      window.location.search !== ''
    ) {
      window.history.replaceState(null, '', BETA_ROUTE_PATHS.inviteHome);
    }
  }, []);

  // 새로고침 뒤에도 저장된 수락 기록으로 수락 가능 여부를 본다(R-01). 상태 기계는 바꾸지 않고 읽기만 한다.
  const [acceptPhase] = useState<OpPhase | null>(() => {
    const stored = tokenPresent ? readInviteToken() : null;
    return stored === null ? null : inviteOpPhase(stored, 'accept');
  });
  // 진행 중·소진·완료 기록이 있으면 수락을 켜지 않는다. 재시도 가능(retryable)은 허용한다.
  const acceptRecordClosed =
    acceptPhase === 'inflight' ||
    acceptPhase === 'retry_inflight' ||
    acceptPhase === 'exhausted' ||
    acceptPhase === 'done';
  // 확인 결과(서버가 유효라고 답한 때만 'valid'). 토큰이 없으면 무효 상태다.
  // 새로고침 뒤에도 저장된 유효 확인 기록이 있으면 첫 렌더부터 유효로 본다(네트워크 없음).
  const [confirmView, setConfirmView] = useState<InviteView | null>(() => {
    const stored = tokenPresent ? readInviteToken() : null;
    return stored !== null && inviteConfirmedValid(stored) ? 'valid' : null;
  });
  const state: InviteState | null = tokenPresent ? stateFromConfirm(confirmView) : 'invalid';
  // 확인은 토큰이 있을 때 1회 보낸다(확인은 토큰을 소비하지 않는다). 저장된 확인 기록이 이미 유효면 네트워크 없이 그 결과를 쓴다.
  // 확인 준비가 안 됐으면(API 꺼짐·주소 없음) 기록도 요청도 만들지 않는다(n-1, 플래그 OFF 시 0건).
  const confirmStarted = useRef(false);
  useEffect(() => {
    if (!tokenPresent || confirmStarted.current) return;
    const token = readInviteToken();
    if (token === null) return;
    if (inviteConfirmedValid(token)) {
      confirmStarted.current = true;
      return;
    }
    if (!betaApi.isAvailable() || !canSendInviteToken()) return;
    const begun = beginInviteAttempt(token, 'confirm');
    if (!begun) return;
    confirmStarted.current = true;
    void betaApi.confirmInvite(token).then((result) => {
      const settled = applySettlementForRequest(
        begun.tokenHash,
        begun.id,
        'confirm',
        toConfirmResponse(result),
      );
      const view = settled.applied ? settled.settlement.view : 'blocked';
      // 확인 요청은 수락을 보낸 적이 없으므로 '이미 수락됨'으로 말하지 않는다. 재시도 뒤 무효는 무효로 보여 준다(m-03).
      setConfirmView(view === 'already_accepted' ? 'invalid' : view);
    });
  }, [tokenPresent]);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<AcceptOutcome | null>(null);
  // 유효 문구와 수락 버튼은 같은 조건으로만 켜진다.
  // 수락 결과가 나오면 확인 문구와 버튼을 함께 닫는다(M-01). 수락 API를 쓸 수 없으면 버튼을 켜지 않는다(m-02).
  const apiReady = betaApi.isAvailable();
  // 재시도 가능한 결과(retry)가 아니면 수락 결과가 끝난 것이다. 끝난 뒤에는 버튼과 유효 문구를 함께 닫는다.
  const acceptClosed = outcome !== null && outcome.view !== 'retry';
  const acceptReady =
    isAcceptReady(state, BETA_PUBLIC_API_ENABLED) &&
    apiReady &&
    !acceptClosed &&
    !acceptRecordClosed;
  // 상단 상태 문구가 실제 상태(미확인·차단·소진)를 말하도록 한다(N-01).
  const hold: 'unknown' | 'blocked' | 'exhausted' | null = entry.unknown
    ? 'unknown'
    : entry.blocked
      ? 'blocked'
      : acceptPhase === 'exhausted'
        ? 'exhausted'
        : null;
  const status = describeStatus(acceptClosed, state, acceptReady, hold);
  // 수락 결과. 성공은 서버가 accepted를 돌려준 때만이다. 실패는 '무효' 문구 하나로 보여 준다.
  // 수락은 1회용 보호 장치를 이 순서로 거친다: 보낼 수 있는지 확인 → 요청 기록 시작 → 요청 → 응답 반영(토큰 해시 일치 확인, 종결, 토큰 삭제).
  // 요청 기록이 진행 중이면 버튼을 잠근다. 결과는 한 가지 상태만 보여 준다(성공과 무효를 함께 보이지 않는다).
  const [next, setNext] = useState<AcceptedView | null>(null);
  async function handleAccept() {
    if (!acceptReady || busy) return;
    if (!betaApi.isAvailable()) return; // n-1: 준비 안 됐으면 요청 기록을 시작하지 않는다
    const token = readInviteToken();
    if (token === null) return;
    if (!canSendInviteToken()) return; // 1. 보낼 수 있는 상태인지(종결·차단 확인)
    const begun = beginInviteAttempt(token, 'accept'); // 2. 요청 기록 시작(진행 중이면 null)
    if (!begun) return;
    setBusy(true);
    const result = await betaApi.acceptInvite(token); // 3. 요청
    setBusy(false);
    const response = toInviteResponse(result);
    if (!response) {
      setOutcome({ view: 'blocked' });
      return;
    }
    // 4. 요청 시점의 토큰 해시·요청 ID가 맞을 때만 반영한다. 수락 종결이면 토큰을 지운다.
    const settled = applySettlementForRequest(begun.tokenHash, begun.id, 'accept', response);
    if (!settled.applied) {
      setOutcome({ view: 'blocked' });
      return;
    }
    const view = settled.settlement.view;
    setOutcome({ view });
    if (view === 'accepted') setNext(acceptedView(SHARED_IDENTITY_AUTH_URL));
  }

  return (
    <AuthFrame
      titleId="invite-title"
      title="초대 링크 확인"
      lead="이 화면을 여는 것만으로는 초대가 사용되지 않아요. 초대 상태를 확인하기만 해요."
      step={<JourneyStepper current={2} />}
      below={
        <>
          <section aria-labelledby="accept-title" className="auth-subpanel">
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
              disabled={!acceptReady || busy}
              aria-describedby="accept-note"
              onClick={handleAccept}
            >
              {acceptReady ? '초대 수락' : '초대 수락 · 준비 중'}
            </button>
            {outcome ? <AcceptOutcomeNote view={outcome.view} /> : null}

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
              {acceptNote(acceptReady, apiReady, acceptClosed, state)}
            </p>
          </section>

          <section aria-labelledby="existing-title" className="auth-subpanel">
            <h2 id="existing-title" className="beta-h3">
              이미 가입하셨나요?
            </h2>
            <p>이미 가입한 계정이 있다면 초대 없이 로그인 화면에서 로그인하세요.</p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인 화면으로 이동
            </Link>
          </section>
        </>
      }
    >
      {/* 수락할 수 있는 정상 상태는 아래 안내와 뜻이 같아 생략한다. 그 밖의 상태는 모두 보인다. */}
      {acceptReady && outcome === null ? null : (
        <p className="beta-state">
          <strong>현재 상태: {status.label}</strong>
          다음 행동: {status.next}
        </p>
      )}
      {outcome !== null ? (
        <p className="beta-alert" role="status">
          수락 결과는 아래에 있어요.
        </p>
      ) : entry.unknown ? (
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
      ) : acceptPhase === 'exhausted' ? (
        <div className="beta-alert beta-alert-danger" role="status">
          <p>지금은 수락 결과를 확인할 수 없어요. 문의 채널로 알려 주세요.</p>
        </div>
      ) : acceptPhase === 'done' ? (
        <p className="beta-alert beta-alert-warn" role="status">
          이전 수락 요청이 끝났어요. 로그인해 보시고, 안 되면 문의해 주세요.
        </p>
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
      ) : confirmView === 'blocked' ? (
        <div className="beta-alert beta-alert-danger" role="status">
          <p>이 링크는 이 탭에서 처리할 수 없어요. 새 탭에서 다시 열어 주세요.</p>
        </div>
      ) : confirmView === 'retry' ? (
        <p className="beta-alert beta-alert-warn" role="status">
          초대 확인 연결이 불안정했어요. 잠시 후 페이지를 다시 열어 주세요.
        </p>
      ) : confirmView === 'retry_exhausted' ? (
        <div className="beta-alert beta-alert-danger" role="status">
          <p>지금은 확인 결과를 알 수 없어요. 문의 채널로 알려 주세요.</p>
        </div>
      ) : (
        <p className="beta-alert beta-alert-warn" role="status">
          초대 확인이 아직 열리지 않아서 이 초대가 유효한지 지금은 알 수 없어요.
        </p>
      )}
    </AuthFrame>
  );
}

// 수락 결과 한 가지 상태. 성공과 무효는 같은 화면에 함께 나오지 않는다.
type AcceptOutcome = { view: InviteSettlementView };
type InviteSettlementView =
  | 'valid'
  | 'accepted'
  | 'invalid'
  | 'already_accepted'
  | 'retry'
  | 'retry_exhausted'
  | 'blocked'
  | 'unavailable'
  | 'general_error';

// 현재 상태 문구. 확인 결과·수락 결과에 맞춰 바뀐다(N-01).
function describeStatus(
  settled: boolean,
  state: InviteState | null,
  acceptReady: boolean,
  hold: 'unknown' | 'blocked' | 'exhausted' | null,
): { label: string; next: string } {
  if (hold === 'unknown') return { label: '처리 결과 미확인', next: '아래 안내를 확인해 주세요.' };
  if (hold === 'blocked')
    return { label: '이 탭에서 처리 불가', next: '아래 안내를 확인해 주세요.' };
  if (hold === 'exhausted') return { label: '재시도 소진', next: '아래 안내를 확인해 주세요.' };
  if (settled) return { label: '수락 결과 나옴', next: '아래 안내를 따라 주세요.' };
  if (state === 'valid') {
    return {
      label: '초대 유효 확인',
      next: acceptReady ? '수락 버튼을 누를 수 있어요.' : '수락 기능이 열리면 누를 수 있어요.',
    };
  }
  if (state === 'invalid') return { label: '초대 무효', next: '아래 안내를 확인해 주세요.' };
  return { label: '초대 확인 전', next: '링크가 유효한지 확인한 뒤 수락 버튼을 눌러요.' };
}

// 수락 영역 안내. 버튼이 왜 꺼졌는지 실제 이유를 말한다(m-02).
function acceptNote(
  ready: boolean,
  apiReady: boolean,
  settled: boolean,
  state: InviteState | null,
): string {
  if (settled) return '수락 결과가 나왔어요. 같은 링크로는 다시 누를 수 없어요.';
  if (ready) return '수락 버튼을 누르면 초대가 1회 사용돼요.';
  if (!apiReady) return '초대 수락 기능이 아직 열리지 않아서 지금은 요청을 보내지 않아요.';
  if (state !== 'valid') return '먼저 초대 확인이 유효해야 수락할 수 있어요.';
  return '수락 기능이 열리면 활성화돼요.';
}

function stateFromConfirm(view: InviteView | null): InviteState | null {
  if (view === 'valid') return 'valid';
  if (view === 'invalid') return 'invalid';
  return null;
}

// 확인 클라이언트 결과를 상태 기계의 응답 형식으로 바꾼다. 응답 본문의 토큰은 다루지 않는다.
function toConfirmResponse(result: ConfirmResult): InviteResponse {
  switch (result.kind) {
    case 'valid':
      return { kind: 'confirm_valid' };
    case 'invalid':
      return { kind: 'confirm_invalid' };
    case 'retryable':
      return { kind: 'retryable', reason: 'server' };
    // 호출 전에 준비 여부를 확인하므로 여기 오지 않는다. 오더라도 기록이 남지 않게 재시도 응답으로 닫는다.
    case 'unavailable':
      return { kind: 'retryable', reason: 'no_response' };
  }
}

// 수락 클라이언트 결과를 상태 기계의 응답 형식으로 바꾼다. 준비 중(unavailable)은 요청 기록을 남기지 않으므로 여기 오지 않는다.
function toInviteResponse(result: AcceptResult): InviteResponse | null {
  switch (result.kind) {
    case 'accepted':
      return { kind: 'accepted' };
    case 'failed':
      return { kind: 'client_error', status: result.status };
    case 'retryable':
      return { kind: 'retryable', reason: 'server' };
    case 'unavailable':
      return null;
  }
}

function AcceptOutcomeNote({ view }: { view: InviteSettlementView }) {
  const copy: Record<Exclude<InviteSettlementView, 'accepted' | 'valid'>, string> = {
    // 400: 종결. 운영자에게 새 초대를 요청하라고 안내한다(재시도 버튼 없음).
    invalid: '초대가 유효하지 않습니다. 운영자에게 새 초대를 요청하세요.',
    already_accepted: '이미 수락됐을 수 있어요. 로그인해 보시고, 안 되면 문의해 주세요.',
    // 500 등 일시 오류: 자동 재전송 없이 사용자가 누를 때만 다시 보낸다.
    retry: '잠시 후 다시 시도해 주세요.',
    // 404: 기능이 열려 있지 않다. 초대 무효로 보이지 않게 쓴다.
    unavailable: '지금은 이용할 수 없습니다.',
    // 403·405·413·415 등: 일반 오류와 문의 안내. 응답 본문의 문구는 쓰지 않는다.
    general_error: '요청을 처리하지 못했어요. 문의 채널로 알려 주세요.',
    retry_exhausted: '지금은 결과를 확인할 수 없어요. 문의 채널로 알려 주세요.',
    blocked: '이 링크는 이 탭에서 처리할 수 없어요. 새 탭에서 다시 열어 주세요.',
  };
  if (view === 'accepted' || view === 'valid') return null;
  return (
    <p className="beta-alert beta-alert-danger" role="status">
      {copy[view]}
    </p>
  );
}
