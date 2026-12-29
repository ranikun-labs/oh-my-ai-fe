import { useEffect, useRef, useState } from 'react';

import { DisconnectAppPicker } from '@/components/beta/DisconnectAppPicker';
import { GoogleDisconnectStart } from '@/components/beta/GoogleDisconnectStart';
import { useServerWait } from '@/components/beta/useServerWait';
import { OFFICIAL_APPS_COPY } from '@/constants/official-apps-copy';
import {
  STORAGE_BLOCKED_CLAUDE_ONLY_COPY,
  STORAGE_BLOCKED_COPY,
  StorageBlockedError,
  startFlowDeps,
} from '@/lib/beta-api/disconnect-browser';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  isDisconnectReady,
  startDisconnect,
} from '@/lib/beta-api/disconnect-handoff';
import {
  clearGoogleDisconnectIn,
  googleDisconnectAvailable,
} from '@/lib/beta-api/google-disconnect';
import { WAKE_FLOW_ENABLED, createWakeTransport } from '@/lib/beta-api/wake';

type Phase =
  | 'idle'
  | 'continue'
  | 'retry'
  | 'delay'
  | 'rate_limited'
  | 'unavailable'
  | 'navigating'
  | 'storage_blocked';

// 실제로 실패했을 때만 색과 글로 함께 알린다.
const FAILURES: Partial<Record<Phase, string>> = {
  retry: '서버를 깨우지 못했어요. 다시 시도해 주세요.',
  delay: '준비 지연: 서버 준비가 9분을 넘었어요. 다시 시도해 주세요.',
  rate_limited: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
  unavailable: DISCONNECT_SCREEN_COPY.unavailable,
  // 저장이 막히면 ①로 가지 않고 설정을 바꿔 다시 누르게 한다. 다시 누르면 같은 버튼으로 재시도된다.
  storage_blocked: `${STORAGE_BLOCKED_COPY} ${STORAGE_BLOCKED_CLAUDE_ONLY_COPY}`,
};

// 해제 시작 버튼. 준비 확인(ready)과 기동 요청(wake)을 ①(최상위 이동) 전에 끝낸다.
// 기능 플래그가 꺼져 있거나 해제 설정이 비어 있으면 아무것도 보이지 않는다(요청 0건). 그때의 안내는 연결 화면이 한다.
function transportOf() {
  return createWakeTransport({
    fetch: (url, init) => fetch(url, init),
    approvedOrigin: DISCONNECT_CONFIG.handoffOrigin,
    enabled: WAKE_FLOW_ENABLED,
  });
}

export function DisconnectStartAction() {
  const { waiting, run } = useServerWait();
  const [phase, setPhase] = useState<Phase>('idle');
  // 앱을 고르는 빌드에서는 고른 앱을 끊는다. 처음에는 아무것도 고르지 않는다.
  const [picked, setPicked] = useState<string | null>(null);
  const app =
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? picked
      : DISCONNECT_CONFIG.clientId;
  // 버튼 활성은 해제 설정만 본다. 서버 준비 확인(wake)은 별도 기능이라 이 조건에 넣지 않는다(RPL-447 MAJOR-1).
  const live = isDisconnectReady(DISCONNECT_CONFIG);
  // 계속 버튼에서 저장이 막히면 사라지는 버튼 대신 새 시작 버튼으로 초점을 옮긴다(문서 처음으로 가지 않게).
  const startRef = useRef<HTMLButtonElement>(null);
  const focusStart = useRef(false);
  useEffect(() => {
    if (phase === 'storage_blocked' && focusStart.current) {
      focusStart.current = false;
      startRef.current?.focus();
    }
  }, [phase]);

  if (!live) return null;

  // ①을 시작한다. 시작 전에 저장한 키와 시각만 세션에 남고, 실제 이동은 최상위 이동 한 번이다.
  const begin = (fromContinue = false) => {
    try {
      // 저장소 접근이 막히면 여기서 던진다. 이후 어떤 저장도 하지 않고 이동하지 않는다.
      const deps = startFlowDeps();
      // 이 버튼은 이메일 이용자의 절차다. 남아 있는 Google 표시를 지워 섞이지 않게 한다.
      clearGoogleDisconnectIn(deps.store);
      const result = startDisconnect(deps, DISCONNECT_CONFIG, app ?? '');
      setPhase(result.kind === 'navigating' ? 'navigating' : 'unavailable');
    } catch (error) {
      // 저장이 막혔으면 이동하지 않는다(키를 저장하지 못한 채 떠나면 복귀 뒤 해제를 끝낼 수 없다).
      if (!(error instanceof StorageBlockedError)) throw error;
      focusStart.current = fromContinue;
      setPhase('storage_blocked');
    }
  };

  const start = async () => {
    const transport = transportOf();
    // 준비 확인 기능이 꺼져 있으면 바로 ①로 간다. 기다릴 서버 확인이 없다.
    if (transport === null) {
      begin();
      return;
    }
    setPhase('idle');
    const outcome = await run(transport);
    if (outcome === null || outcome.kind === 'cancelled') return;
    if (outcome.kind === 'ready') {
      // 처음 누른 직후 준비돼 있었으면 바로 ①로 간다. 기다린 뒤라면 사용자가 '계속'을 눌러야 한다.
      if (!outcome.waited) begin();
      else setPhase('continue');
      return;
    }
    if (outcome.kind === 'timeout') setPhase('delay');
    else setPhase(outcome.kind === 'rate_limited' ? 'rate_limited' : 'retry');
  };

  const google = googleDisconnectAvailable();
  const waitingText = waiting
    ? '서버를 깨우는 중입니다. 최대 약 10분 걸릴 수 있어요.'
    : phase === 'continue'
      ? '서버가 준비됐어요. 계속하면 연결 해제 화면으로 이동해요.'
      : phase === 'navigating'
        ? DISCONNECT_SCREEN_COPY.in_progress
        : null;
  // 저장 막힘 안내의 둘째 문장은 Claude만 말하므로 앱을 고르는 빌드에서는 뺀다.
  const failure =
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && phase === 'storage_blocked'
      ? STORAGE_BLOCKED_COPY
      : FAILURES[phase];

  return (
    <div className="look-off">
      {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? (
        <DisconnectAppPicker
          value={picked}
          onChange={setPicked}
          disabled={waiting || phase === 'navigating'}
        />
      ) : null}
      <div className="look-ways">
        <div>
          {google ? <p className="beta-label">이메일로 가입했다면</p> : null}
          <p className="beta-note">
            다음 화면에서 이메일과 비밀번호로 다시 로그인해야 연결을 끊을 수 있어요.
          </p>
          {phase === 'continue' ? (
            <button type="button" className="beta-btn beta-btn-primary" onClick={() => begin(true)}>
              계속
            </button>
          ) : null}
          {phase === 'retry' || phase === 'delay' || phase === 'rate_limited' ? (
            <button
              type="button"
              className="beta-btn beta-btn-second"
              disabled={waiting}
              onClick={() => void start()}
            >
              다시 시도
            </button>
          ) : null}
          {phase === 'idle' ||
          phase === 'unavailable' ||
          phase === 'navigating' ||
          phase === 'storage_blocked' ? (
            <button
              ref={startRef}
              type="button"
              className="beta-btn beta-btn-second"
              disabled={waiting || phase === 'navigating' || app === null}
              onClick={() => void start()}
            >
              연결 해제 시작
            </button>
          ) : null}
          {waitingText ? (
            <p className="beta-note" role="status">
              {waitingText}
            </p>
          ) : null}
          {failure ? (
            <p className="look-warn" role="status">
              {failure}
            </p>
          ) : null}
        </div>
        {google ? (
          <div>
            <p className="beta-label">Google로 가입했다면</p>
            <GoogleDisconnectStart
              label="Google로 로그인하고 연결 끊기"
              app={import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? picked : undefined}
            />
            <p className="beta-note">
              Google로 다시 로그인한 뒤 연결을 끊어요. 로그인하고 10분 안에 마쳐야 해요.
            </p>
          </div>
        ) : null}
      </div>
      <p className="beta-note">
        버튼을 누른 뒤 오류가 나오면 해제가 끝난 것이 아니에요. 허용한 권한이 그대로 남아 있어요.
        {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
          ? OFFICIAL_APPS_COPY.serverError
          : null}
      </p>
    </div>
  );
}
