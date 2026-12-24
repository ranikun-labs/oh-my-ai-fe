import { useState } from 'react';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { devAiAuth } from '@/lib/devai-auth';
import { createMockDocumentHub, MOCK_SCENARIOS } from '@/lib/document-hub/mock';

import { ApiDocumentHub } from './ApiDocumentHub';
import { DocumentHubApp } from './DocumentHubApp';

// 데이터 연결을 정하는 유일한 곳. 아직 가짜 데이터가 기본이고, 켠 운영 빌드는 scripts/document-hub-gate.ts가 막는다.
// 시안을 볼 때 주소에 ?mock=normal이나 ?mock=empty처럼 붙이면 로그인 없이 그 상태로 시작한다.
// ?mock=off는 실제 API 연결 코드로 연다. 가짜 서버로 시험할 때만 쓴다. 이 값은 처음 열 때 한 번 읽는다.
const DELAY_MS = 200;
const requested = new URLSearchParams(window.location.search).get('mock');
const connected = requested === 'off' && devAiAuth.isAvailable();
const scenario = MOCK_SCENARIOS.find((name) => name === requested);
const sample = createMockDocumentHub(scenario ?? 'normal', DELAY_MS);
const signedOut = createMockDocumentHub('signed-out', DELAY_MS);

function SampleDocumentHub() {
  // 들어올 때 한 번만 정한다. 글을 쓰는 중에 로그인이 풀려도 화면을 갈아 끼워 쓰던 글을 지우지 않는다.
  const [client] = useState(() =>
    scenario !== undefined || devAiAuth.getStatus() === 'signed_in' ? sample : signedOut,
  );
  return <DocumentHubApp client={client} />;
}

export default function DocumentHubEntry() {
  return connected ? (
    <ApiDocumentHub origin={APPROVED_BETA_API_ORIGIN} auth={devAiAuth} />
  ) : (
    <SampleDocumentHub />
  );
}
