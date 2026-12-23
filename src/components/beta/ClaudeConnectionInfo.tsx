import { useState } from 'react';

import { MCP_CONNECTION_INFO, type McpConnectionInfo } from '@/lib/beta-api/connection-info';

type CopyState = { label: string; ok: boolean } | null;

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
    } catch {
      setCopied({ label, ok: false });
    }
  };

  const rows = [
    { label: '서버 주소', value: info.serverUrl },
    { label: '클라이언트 ID', value: info.clientId },
  ].filter((row) => only === undefined || row.label === only);
  return (
    <div className="beta-field">
      {rows.map((row) => (
        <div key={row.label} className="beta-row">
          <span className="beta-label">{row.label}</span>
          <code className="beta-code" style={{ overflowWrap: 'anywhere' }}>
            {row.value}
          </code>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={() => void copy(row.label, row.value)}
          >
            {row.label} 복사
          </button>
        </div>
      ))}
      <p className="beta-note" role="status">
        {copied === null
          ? ''
          : copied.ok
            ? `${copied.label} 복사를 마쳤어요.`
            : `${copied.label} 복사가 안 됐어요. 값을 직접 선택해 복사해 주세요.`}
      </p>
    </div>
  );
}
