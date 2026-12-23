import { useCallback, useRef, useState } from 'react';

// 인증 입력 화면의 제출 게이트. 제출 경로가 없으면(null) 요청을 만들지 않고 '준비 중'만 보여 준다.
// 같은 제출이 끝나기 전에는 다시 보내지 않는다(useRef로 막아 동기 연타도 한 번만 보낸다).
// 'done'은 제출 함수가 서버의 성공 응답을 확인했을 때만 돌려준다. 제출 함수가 없으면 성공 상태는 생기지 않는다(가짜 성공 금지).

export type SubmitOutcome = 'failed' | 'expired' | 'network' | 'done';
export type SubmitPhase = 'idle' | 'preparing' | 'submitting' | SubmitOutcome;

export type SubmitFn<I> = (target: string, input: I) => Promise<SubmitOutcome>;

export function useGatedSubmit<I>(target: string | null, submit: SubmitFn<I> | undefined) {
  const ready = target !== null && submit !== undefined;
  const [phase, setPhase] = useState<SubmitPhase>(ready ? 'idle' : 'preparing');
  const inFlight = useRef(false);

  const run = useCallback(
    async (input: I) => {
      if (!ready || target === null || submit === undefined) {
        setPhase('preparing');
        return;
      }
      if (inFlight.current) return;
      inFlight.current = true;
      setPhase('submitting');
      try {
        setPhase(await submit(target, input));
      } catch {
        // 실패 원인(응답 본문 등)은 화면이나 로그에 남기지 않고 네트워크 실패로만 표시한다.
        setPhase('network');
      } finally {
        inFlight.current = false;
      }
    },
    [ready, target, submit],
  );

  return { phase, run, ready, busy: phase === 'submitting' };
}
