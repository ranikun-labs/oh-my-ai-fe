import { useEffect, useRef, useState } from 'react';

import { awaitServerReady, type WaitOutcome, type WakeTransport } from '@/lib/beta-api/wake';

// 서버 준비 대기 훅. 한 번에 하나의 대기만 돈다(두 번째 호출은 null).
// 언마운트되면 진행 중인 ready 조회와 타이머를 끊는다. 화면을 떠난 뒤 상태를 바꾸지 않는다.
// 대기 시작은 호출자가 명시적으로 한다. 마운트만으로는 아무 요청도 보내지 않는다(StrictMode 중복 0).
export function useServerWait(): {
  waiting: boolean;
  run: (transport: WakeTransport) => Promise<WaitOutcome | null>;
} {
  const [waiting, setWaiting] = useState(false);
  const running = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      running.current?.abort();
      running.current = null;
    };
  }, []);

  const run = async (transport: WakeTransport): Promise<WaitOutcome | null> => {
    if (running.current !== null) return null;
    const controller = new AbortController();
    running.current = controller;
    setWaiting(true);
    try {
      return await awaitServerReady({ transport }, controller.signal);
    } finally {
      if (running.current === controller) running.current = null;
      setWaiting(false);
    }
  };

  return { waiting, run };
}
