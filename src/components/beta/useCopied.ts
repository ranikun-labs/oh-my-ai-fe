import { useEffect, useRef, useState } from 'react';

// 방금 복사한 항목을 2초 동안 기억한다. 버튼 글자만 잠깐 바꾸는 데 쓴다.
// 버튼의 aria-label은 바꾸지 않는다. 화면 낭독기에는 role="status" 알림 한 번만 들리게 하기 위해서다.
export function useCopied() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const mark = (key: string | null) => {
    clearTimeout(timer.current);
    setCopied(key);
    if (key !== null) timer.current = setTimeout(() => setCopied(null), 2000);
  };
  return [copied, mark] as const;
}
