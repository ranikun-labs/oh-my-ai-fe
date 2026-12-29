import { useState } from 'react';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { devAiAuth } from '@/lib/devai-auth';
import { createMockDocumentHub, MOCK_SCENARIOS } from '@/lib/document-hub/mock';

import { ApiDocumentHub } from './ApiDocumentHub';
import { DocumentHubApp } from './DocumentHubApp';

// 데이터 연결을 정하는 유일한 곳. 언제나 실제 API를 쓰고, 화면 시험용 빌드와 화면 미리보기 서버만 예시 자료를 쓴다(scripts/document-hub-gate.ts).
// 예시 자료를 볼 때 주소에 ?mock=normal이나 ?mock=empty처럼 붙이면 로그인 없이 그 상태로 시작한다.
function createSamples() {
  const delayMs = 200;
  const requested = new URLSearchParams(window.location.search).get('mock');
  const scenario = MOCK_SCENARIOS.find((name) => name === requested);
  return {
    scenario,
    sample: createMockDocumentHub(scenario ?? 'normal', delayMs),
    signedOut: createMockDocumentHub('signed-out', delayMs),
  };
}
const samples = import.meta.env.DOCUMENT_HUB_SAMPLE === 'true' ? createSamples() : null;

function SampleDocumentHub({ scenario, sample, signedOut }: ReturnType<typeof createSamples>) {
  // 들어올 때 한 번만 정한다. 글을 쓰는 중에 로그인이 풀려도 화면을 갈아 끼워 쓰던 글을 지우지 않는다.
  const [client] = useState(() =>
    scenario !== undefined || devAiAuth.getStatus() === 'signed_in' ? sample : signedOut,
  );
  return <DocumentHubApp client={client} />;
}

export default function DocumentHubEntry() {
  return samples === null ? (
    <ApiDocumentHub origin={APPROVED_BETA_API_ORIGIN} auth={devAiAuth} />
  ) : (
    <SampleDocumentHub {...samples} />
  );
}
