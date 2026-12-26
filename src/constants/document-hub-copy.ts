/// <reference types="vite/client" />
// 문서 허브 공개 전후의 개인정보 처리방침·이용약관 문구(RPL-633).
// 스위치(VITE_DEVAI_DOCUMENT_HUB_ENABLED)가 꺼진 빌드는 off 문구를, 켜진 빌드는 on 문구를 쓴다.
// off 값은 지금 공개된 문구와 글자 하나까지 같아야 한다. src/constants/legal-hub-off.test.ts가 고정한다.
// on 값은 확정 전 후보다. 법률 확인이 끝나지 않은 사실은 [확인 중]으로 남기고, 보관 기간·수신자·국외 이전을 추정하지 않는다.
// 이용약관 on 값은 버전 1.0 아래에서 바뀐다. 허브를 공개하기 전에 TERMS_VERSION과 서버 약관 목록을 함께 올린다(legal-hub 질문 참고).
// 연결 화면·안내 화면(GuidePage, ConnectPage)의 4개 문구는 PR #68이 두 파일을 고치므로 이 PR에서 연결하지 않는다.
// document-hub-open.ts와 같은 스위치를 읽는다. 이 모듈은 설정 파일(vite.config.ts)과 법률 검사 스크립트에서도 불리는데,
// 거기서는 import.meta.env가 없거나 타입이 없다. 그때는 꺼진 것으로 본다(검사는 꺼진 문구로 돈다).
const DOCUMENT_HUB_OPEN: boolean =
  typeof import.meta.env !== 'undefined' &&
  import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true';

export interface HubCopyPair {
  readonly off: string;
  readonly on: string;
}

export const HUB_COPY = {
  toolPurpose: {
    off: '요청한 결과 제공(따로 저장하지 않음)',
    on: '요청한 결과 제공과 글 저장(이용자가 요청한 글을 웹에서 관리하고, 연결한 AI가 찾아 읽을 수 있게 함)',
  },
  toolInfo: {
    off: '도구에 보낸 내용과 결과',
    on: '도구에 보낸 내용과 결과. 글 기능에서는 글 제목, 본문(Markdown 원문), 카테고리 이름, 만든 시각과 고친 시각, 글을 만든 곳(웹 또는 AI 연결)',
  },
  toolBullet: {
    off: 'Dev AI 도구에 보낸 입력과 결과는 처리한 뒤 따로 저장하지 않습니다.',
    on: '글 기능으로 저장하는 글의 제목과 본문은 2절의 기간 동안 보관합니다. 그 밖의 도구 입력과 결과는 처리한 뒤 따로 저장하지 않습니다. [확인 중: 그 밖의 항목이 맞는지 법률 확인 필요]',
  },
  ownerAwsInfo: {
    off: '계정·로그인·연결 정보, 도구 요청, 서버 기록, 인증 메일',
    on: '계정·로그인·연결 정보, 도구 요청, 글(제목·본문·카테고리), 서버 기록, 인증 메일',
  },
  awsSeoul: {
    off: '계정·로그인·연결 정보는 AWS 서울 지역에 저장하고, 인증 메일도 서울 지역에서 보냅니다.',
    on: '계정·로그인·연결 정보는 AWS 서울 지역에 저장하고, 인증 메일도 서울 지역에서 보냅니다. 글도 AWS 서울 지역(ap-northeast-2)의 저장소에 저장합니다. [확인 중: 실제 저장 위치 적용 여부를 배포 전에 확인]',
  },
  aiDelivery: {
    off: '이용자가 Claude에 Dev AI를 연결하면, 이용자가 요청한 도구의 결과가 Claude로 전달됩니다. 그 뒤의 처리에는 그 회사의 정책이 적용됩니다.',
    on: '이용자가 Claude에 Dev AI를 연결하면, 이용자가 요청한 도구의 결과가 Claude로 전달됩니다. 연결한 AI가 저장된 글을 읽으면 글 내용도 Claude로 전달됩니다. 그 뒤의 처리에는 그 회사의 정책이 적용되며, 운영자는 그 회사가 받은 내용을 지울 수 없습니다. [확인 중: Claude 회사의 학습 사용 여부와 서버 위치]',
  },
  termsUse: {
    off: '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 합니다.',
    on: '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 하고, 요청한 글을 찾고 읽고 새로 만들 수 있게 합니다. 글의 고치기와 지우기는 웹에서만 합니다.',
  },
  termsDisconnect: {
    off: '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정은 남습니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
    on: '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정과 저장된 글은 남습니다. 끊은 뒤에는 그 AI가 글을 읽거나 새로 만들 수 없습니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
  },
} satisfies Record<string, HubCopyPair>;

export type HubCopyKey = keyof typeof HUB_COPY;

export function pickHubCopy(enabled: boolean, key: HubCopyKey): string {
  const pair = HUB_COPY[key];
  return enabled ? pair.on : pair.off;
}

export function hubCopy(key: HubCopyKey): string {
  return pickHubCopy(DOCUMENT_HUB_OPEN, key);
}

// 허브를 켰을 때만 보이는 2절 보관 기간 행과 3절 삭제 항목. 끈 빌드에서는 빈 배열이라 표와 목록이 그대로다.
export const HUB_RETENTION_ROWS: string[][] = DOCUMENT_HUB_OPEN
  ? [
      [
        '글(제목, 본문), 카테고리, 글 사용량',
        '이용자가 지우거나 탈퇴 처리할 때까지 보관합니다. 글은 자동으로 사라지지 않습니다. 지운 뒤 운영 백업에는 최대 35일 남습니다.',
      ],
      [
        '글 요청 기록(같은 요청 중복 방지)',
        '24시간 뒤에는 새 요청으로 봅니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
      ],
      ['문서 허브 호출 횟수 기록', '[확인 중: 보관 기간]'],
      ['탈퇴 때 남기는 삭제 기록', '[확인 중: 보관 기간과 계정 번호 포함 여부]'],
    ]
  : [];

export const HUB_DELETE_ITEMS: string[] = DOCUMENT_HUB_OPEN
  ? [
      '글과 카테고리는 웹에서 지우면 바로 사라지고 되돌릴 수 없습니다. 다만 운영 백업에는 지운 날부터 최대 35일 남습니다.',
      '탈퇴가 처리되면 글, 카테고리, 사용량을 지웁니다. 지우는 시점은 [확인 중]입니다.',
      '외부 AI 연결을 끊어도 글은 지워지지 않습니다.',
    ]
  : [];
