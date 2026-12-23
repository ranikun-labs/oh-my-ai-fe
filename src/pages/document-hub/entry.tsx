import { createMockDocumentHub, MOCK_SCENARIOS } from '@/lib/document-hub/mock';

import { DocumentHubApp } from './DocumentHubApp';

// 데이터 연결을 정하는 유일한 곳. 지금은 실제 API가 없어 가짜 데이터만 쓴다.
// 실제 API가 생기면 여기서 만드는 client만 바꾸고 scripts/document-hub-gate.ts의 차단을 함께 푼다.
// 시안을 볼 때 주소에 ?mock=empty처럼 붙이면 그 상태로 시작한다.
const requested = new URLSearchParams(window.location.search).get('mock');
const client = createMockDocumentHub(
  MOCK_SCENARIOS.find((name) => name === requested) ?? 'normal',
  200,
);

export default function DocumentHubEntry() {
  return <DocumentHubApp client={client} />;
}
