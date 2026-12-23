import { useState } from 'react';

import { devAiAuth } from '@/lib/devai-auth';
import { createMockDocumentHub, MOCK_SCENARIOS } from '@/lib/document-hub/mock';

import { DocumentHubApp } from './DocumentHubApp';

// 데이터 연결을 정하는 유일한 곳. 지금은 실제 API가 없어 가짜 데이터만 쓴다.
// 실제 API가 생기면 여기서 만드는 client만 바꾸고 scripts/document-hub-gate.ts의 차단을 함께 푼다.
// 시안을 볼 때 주소에 ?mock=normal이나 ?mock=empty처럼 붙이면 로그인 없이 그 상태로 시작한다.
const DELAY_MS = 200;
const requested = new URLSearchParams(window.location.search).get('mock');
const scenario = MOCK_SCENARIOS.find((name) => name === requested);
const sample = createMockDocumentHub(scenario ?? 'normal', DELAY_MS);
const signedOut = createMockDocumentHub('signed-out', DELAY_MS);

export default function DocumentHubEntry() {
  // 들어올 때 한 번만 정한다. 글을 쓰는 중에 로그인이 풀려도 화면을 갈아 끼워 쓰던 글을 지우지 않는다.
  const [client] = useState(() =>
    scenario !== undefined || devAiAuth.getStatus() === 'signed_in' ? sample : signedOut,
  );
  return <DocumentHubApp client={client} />;
}
