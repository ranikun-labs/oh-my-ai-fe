// 무료 Beta 임시 홈페이지의 준비 상태 원본. 실제 API(신청·로그인·연결 상태)가 생기면 이 파일의 값만 교체한다.
// 지금은 API가 없으므로 모든 값은 "준비 중"·"안내"다. 가짜 성공 상태를 만들지 않는다.

export type FeatureAvailability = 'preparing' | 'available';

// 무료 Beta 신청 API가 아직 없다(RPL-464). 신청 폼을 가짜로 제출하지 않는다.
export const BETA_APPLICATION_AVAILABILITY: FeatureAvailability = 'preparing';

// Shared Identity 연동 계약이 확인되지 않았다. 로그인은 비활성으로 둔다.
export const LOGIN_AVAILABILITY: FeatureAvailability = 'preparing';

export const LOCAL_HARNESS_DOCS_URL = 'https://github.com/ranikun-labs/oh-my-ai#readme';

export type ClientSupportStatus = 'checking' | 'unconfirmed' | 'unsupported';

export interface ClientSupportRow {
  client: string;
  status: ClientSupportStatus;
}

// Beta에서 원격 도구는 문서 찾기(knowledge_resolve) 1개만 제공한다.
export const CLIENT_SUPPORT_ROWS: readonly ClientSupportRow[] = [
  { client: 'Claude 웹', status: 'checking' },
  { client: 'Claude Code', status: 'checking' },
  { client: 'Codex', status: 'unconfirmed' },
  { client: 'ChatGPT 웹', status: 'unsupported' },
];

export const CLIENT_SUPPORT_LABEL: Record<ClientSupportStatus, string> = {
  checking: '확인 중',
  unconfirmed: '확인 필요',
  unsupported: '지원 안 함',
};

// 연결 상태 설명. 실제 연결 상태를 보여주는 것이 아니라 "이런 단계가 있다"는 안내다.
export const CONNECTION_STATE_GUIDE: readonly string[] = [
  '승인됨: 베타 신청이 승인된 상태',
  '서버 준비 중: 연결 준비에 약 2분이 걸린다',
  '등록됨: 클라이언트에 주소가 등록됐지만 아직 호출이 확인되지 않은 상태',
  '첫 호출 확인됨: 실제로 도구가 호출되어 연결이 끝난 상태',
  '실패·만료: 연결이 끊겨 다시 연결해야 하는 상태',
];
