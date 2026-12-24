import { Fragment, useState } from 'react';

import { useCopied } from '@/components/beta/useCopied';
import { MCP_CONNECTION_INFO, type McpConnectionInfo } from '@/lib/beta-api/connection-info';

type CopyState = { label: string; ok: boolean } | null;

// 긴 주소가 낱말 중간에서 끊기지 않게 점 뒤에 줄바꿈 자리를 둔다. 글자는 더하거나 빼지 않는다.
function DotBreaks({ value }: { value: string }) {
  return value.split('.').map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? (
        <>
          .<wbr />
        </>
      ) : null}
      {part}
    </Fragment>
  ));
}

// Claude에 등록할 서버 주소와 클라이언트 ID. 둘 다 있을 때만 값을 보이고 복사하게 한다.
// only를 주면 그 값 하나만 보인다. 등록 순서가 값을 넣는 단계 안에 둘 때 쓴다.
export function ClaudeConnectionInfo({
  info = MCP_CONNECTION_INFO,
  only,
}: {
  info?: McpConnectionInfo | null;
  only?: '서버 주소' | '클라이언트 ID';
}) {
  const [copied, setCopied] = useState<CopyState>(null);
  const [recent, markRecent] = useCopied();

  if (info === null) {
    return (
      <div className="beta-field">
        <p>
          <code className="beta-code">준비 중</code>
        </p>
        <p className="beta-note">
          연결 정보를 준비하고 있어요. 준비되면 이곳에 서버 주소와 클라이언트 ID가 함께 보여요.
        </p>
        <button type="button" className="beta-btn beta-btn-second" disabled>
          주소 복사 · 준비 중
        </button>
      </div>
    );
  }

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied({ label, ok: true });
      markRecent(label);
    } catch {
      setCopied({ label, ok: false });
      markRecent(null);
    }
  };

  const rows = [
    { label: '서버 주소', value: info.serverUrl },
    { label: '클라이언트 ID', value: info.clientId },
  ].filter((row) => only === undefined || row.label === only);
  return (
    <div className="beta-field">
      {rows.map((row) => (
        <div key={row.label} className="look-value">
          <span className="beta-label">{row.label}</span>
          <code>
            <DotBreaks value={row.value} />
          </code>
          <button
            type="button"
            className="look-copy"
            aria-label={`${row.label} 복사`}
            onClick={() => void copy(row.label, row.value)}
          >
            {recent === row.label ? '복사됨' : '복사'}
          </button>
        </div>
      ))}
      <p className={copied?.ok === false ? 'look-warn' : 'beta-note'} role="status">
        {copied === null
          ? ''
          : copied.ok
            ? `${copied.label} 복사를 마쳤어요.`
            : `${copied.label} 복사가 안 됐어요. 값을 직접 선택해 복사해 주세요.`}
      </p>
    </div>
  );
}
