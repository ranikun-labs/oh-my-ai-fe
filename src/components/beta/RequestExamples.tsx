import { useState } from 'react';

import { useCopied } from '@/components/beta/useCopied';

// Claude에 보낼 요청 예시. 문장을 그대로 복사할 수 있다. 연결 화면과 가이드가 함께 쓴다.
export function RequestExamples({ requests }: { requests: readonly string[] }) {
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [copied, markCopied] = useCopied();

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(text);
      setFailed(false);
      setNotice(
        `“${text}” 문장을 복사했어요. Dev AI를 연결한 Claude의 새 대화에 붙여 넣어 보내 주세요.`,
      );
    } catch {
      markCopied(null);
      setFailed(true);
      setNotice('복사가 안 됐어요. 문장을 직접 선택해 복사해 주세요.');
    }
  };

  return (
    <div className="look-asks">
      {requests.map((text) => (
        <div key={text} className="look-ask">
          <p className="beta-req">{text}</p>
          <button
            type="button"
            className="look-copy"
            aria-label={`“${text}” 복사`}
            onClick={() => void copy(text)}
          >
            {copied === text ? '복사됨' : '복사'}
          </button>
        </div>
      ))}
      <p className={failed ? 'look-warn' : 'beta-note'} role="status">
        {notice}
      </p>
    </div>
  );
}
