import { useCallback, useEffect, useState } from 'react';

import { safely } from '@/lib/document-hub/safely';
import type { HubResult } from '@/lib/document-hub/types';

interface Settled<T> {
  load: () => Promise<HubResult<T>>;
  attempt: number;
  result: HubResult<T>;
}

// 화면을 열 때 한 번 읽는다. 조건이 바뀌거나 화면을 떠나면 늦게 온 응답은 버린다.
// load는 useCallback으로 고정해서 넘긴다. result가 null이면 불러오는 중이다. last는 다시 읽는 동안 보여 줄 직전 결과다.
// good은 마지막으로 잘 읽은 값이다. 다시 읽다 실패해도 이미 보이던 화면을 치우지 않을 때 쓴다.
export function useLoad<T>(load: () => Promise<HubResult<T>>) {
  const [attempt, setAttempt] = useState(0);
  const [good, setGood] = useState<T | null>(null);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    let live = true;
    void safely(load).then((result) => {
      if (!live) return;
      setSettled({ load, attempt, result });
      if (result.ok) setGood(result.value);
    });
    return () => {
      live = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const current = settled !== null && settled.load === load && settled.attempt === attempt;
  return {
    result: current ? settled.result : null,
    last: settled !== null && settled.load === load ? settled.result : null,
    good,
    reload,
  };
}
