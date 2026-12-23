import { useState } from 'react';

import { GoogleDisconnectStart } from '@/components/beta/GoogleDisconnectStart';
import { useServerWait } from '@/components/beta/useServerWait';
import { CLAUDE_CONNECTORS_URL } from '@/constants/claude-links';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { flowDeps } from '@/lib/beta-api/disconnect-browser';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  isDisconnectReady,
  startDisconnect,
} from '@/lib/beta-api/disconnect-handoff';
import { clearGoogleDisconnect, googleDisconnectAvailable } from '@/lib/beta-api/google-disconnect';
import { WAKE_FLOW_ENABLED, createWakeTransport } from '@/lib/beta-api/wake';

type Phase =
  'idle' | 'continue' | 'retry' | 'delay' | 'rate_limited' | 'unavailable' | 'navigating';

// 해제 시작 버튼. 준비 확인(ready)과 기동 요청(wake)을 ①(최상위 이동) 전에 끝낸다.
// 기능 플래그가 꺼져 있거나 해제 설정이 비어 있으면 버튼 대신 지금 할 수 있는 방법을 안내한다(요청 0건).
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
  // 버튼 활성은 해제 설정만 본다. 서버 준비 확인(wake)은 별도 기능이라 이 조건에 넣지 않는다(RPL-447 MAJOR-1).
  const live = isDisconnectReady(DISCONNECT_CONFIG);

  if (!live) {
    return (
      <div className="beta-state">
        <strong>지금 할 수 있는 방법</strong>
        <p>
          Claude의 커넥터 설정에서 Dev AI를 찾아 제거해요.{' '}
          <a className="beta-link" href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer">
            Claude 커넥터 설정 열기(새 탭)
          </a>
        </p>
        <p>Claude에서 제거해도 Dev AI에 허용한 권한이 바로 없어지지는 않아요.</p>
        <p>
          Dev AI 권한을 직접 끊는 기능은 준비 중이에요. 궁금한 점은{' '}
          {PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.
        </p>
      </div>
    );
  }

  // ①을 시작한다. 시작 전에 저장한 키와 시각만 세션에 남고, 실제 이동은 최상위 이동 한 번이다.
  const begin = () => {
    // 이 버튼은 이메일 이용자의 절차다. 남아 있는 Google 표시를 지워 섞이지 않게 한다.
    clearGoogleDisconnect();
    const result = startDisconnect(flowDeps(), DISCONNECT_CONFIG, DISCONNECT_CONFIG.clientId ?? '');
    setPhase(result.kind === 'navigating' ? 'navigating' : 'unavailable');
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

  return (
    <div>
      {waiting ? (
        <p className="beta-note" role="status">
          서버를 깨우는 중입니다. 최대 약 10분 걸릴 수 있어요.
        </p>
      ) : null}
      {phase === 'continue' ? (
        <p className="beta-note" role="status">
          서버가 준비됐어요. 계속하면 연결 해제 화면으로 이동해요.
        </p>
      ) : null}
      {phase === 'retry' ? (
        <p className="beta-note" role="status">
          서버를 깨우지 못했어요. 다시 시도해 주세요.
        </p>
      ) : null}
      {phase === 'delay' ? (
        <p className="beta-note" role="status">
          준비 지연: 서버 준비가 9분을 넘었어요. 다시 시도해 주세요.
        </p>
      ) : null}
      {phase === 'rate_limited' ? (
        <p className="beta-note" role="status">
          요청이 많아요. 잠시 후 다시 시도해 주세요.
        </p>
      ) : null}
      {phase === 'unavailable' ? (
        <p className="beta-note" role="status">
          {DISCONNECT_SCREEN_COPY.unavailable}
        </p>
      ) : null}
      {phase === 'navigating' ? (
        <p className="beta-note" role="status">
          {DISCONNECT_SCREEN_COPY.in_progress}
        </p>
      ) : null}
      {phase === 'continue' ? (
        <button type="button" className="beta-btn beta-btn-primary" onClick={begin}>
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
      {phase === 'idle' || phase === 'unavailable' || phase === 'navigating' ? (
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={waiting || phase === 'navigating'}
          onClick={() => void start()}
        >
          연결 해제 시작
        </button>
      ) : null}
      {googleDisconnectAvailable() ? (
        <>
          <p className="beta-note">
            Google로 가입했다면 Google로 다시 로그인한 뒤 연결을 끊어요. 로그인하고 10분 안에 마쳐야
            해요.
          </p>
          <GoogleDisconnectStart label="Google로 로그인하고 연결 끊기" />
        </>
      ) : null}
    </div>
  );
}
