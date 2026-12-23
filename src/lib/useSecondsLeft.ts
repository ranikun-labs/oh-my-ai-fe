import { useEffect, useState } from 'react';

// 시작한 때부터 seconds가 지날 때까지 남은 초. 시작 전(null)이거나 끝나면 0이다.
export function useSecondsLeft(startedAt: number | null, seconds: number): number {
  const [now, setNow] = useState(() => Date.now());
  const left =
    startedAt === null
      ? 0
      : Math.min(seconds, Math.max(0, Math.ceil((startedAt + seconds * 1000 - now) / 1000)));
  const running = left > 0;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [running, startedAt]);
  return left;
}
