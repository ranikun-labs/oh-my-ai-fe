// 문서 허브 공개 후보 문구(RPL-633). 화면과 문서는 스위치가 켜진 빌드에서만 이 파일을 참조한다.
// 호출부는 import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true' 를 그 자리에서 비교해 고른다.
// 스위치가 꺼진 빌드에서는 그 가지가 통째로 빠져 이 모듈도 번들에 들어가지 않는다(번들 검사: scripts/check-hub-off-bundle.mjs).
// 법률 확인이 끝나지 않은 사실은 [확인 중]으로 둔다. 100일은 문서 본문에 쓰지 않는다.
import { buildPrivacyPolicyWith, type PolicyExtras } from './privacy-policy';
import { buildTermsWith } from './terms';
import type { CopyKey, CopyTable } from './document-hub-copy';
import type { LegalDocument } from './legal-document';
import type { LegalOwnerFields } from './legal-owner-fields';
import { DOCUMENT_HUB_LEGAL } from './document-hub-legal';

export const CANDIDATE_COPY: CopyTable = {
  toolPurpose:
    '요청한 결과 제공과 글 저장(이용자가 요청한 글을 웹에서 관리하고, 연결한 AI가 찾아 읽을 수 있게 함)',
  toolInfo:
    '도구에 보낸 내용과 결과. 글 기능에서는 글 제목, 본문(Markdown 원문), 카테고리 이름, 만든 시각과 고친 시각, 글을 만든 곳(웹 또는 AI 연결)',
  toolBullet:
    '글 기능으로 저장하는 제목, 본문, 카테고리, 만든 시각과 고친 시각, 저장한 곳(웹 또는 AI 연결)은 이용자가 지우거나 탈퇴할 때까지 보관합니다. 그 밖의 도구 입력과 결과는 처리한 뒤 따로 저장하지 않습니다. 문서 제목과 본문은 서비스 기록에 남기지 않도록 설계했습니다. 문서에 비밀번호나 주민등록번호 같은 정보와 다른 사람의 개인정보를 적지 마세요. [확인 중: 그 밖의 항목이 맞는지 법률 확인 필요]',
  ownerAwsInfo:
    '계정·로그인·연결 정보, 도구 요청, 글(제목·본문·카테고리·만든 시각과 고친 시각·저장한 곳), 서버 기록, 인증 메일',
  awsSeoul:
    '계정·로그인·연결 정보는 AWS 서울 지역에 저장하고, 인증 메일도 서울 지역에서 보냅니다. 글도 AWS 서울 지역의 저장소에 저장합니다.',
  aiDelivery:
    '이용자가 허용한 AI 앱(Claude, ChatGPT)은 Dev AI의 도구 결과를 받고, 저장된 글을 읽거나 새로 만들 수 있습니다. 읽은 내용은 그 회사에 전달되며, 그 뒤의 처리에는 그 회사의 정책이 적용됩니다. 가져간 글의 보관 기간도 그 회사의 정책을 따르며, 운영자는 그 회사가 받은 내용을 지울 수 없습니다. 개인 요금제에서는 연결한 앱에서 가져온 내용이 그 회사의 모델 개선(학습)에 쓰일 수 있고, 이용자가 각 서비스 설정에서 끌 수 있습니다. 피드백으로 보낸 대화는 끈 뒤에도 쓰일 수 있습니다. ChatGPT 개인 계정은 기본값이 켜져 있습니다. 두 회사 모두 미국을 포함한 해외에서 처리합니다. AI로는 글을 고치거나 지울 수 없습니다. 자세한 내용은 두 회사의 개인정보처리방침을 보세요: Anthropic https://www.anthropic.com/legal/privacy , OpenAI https://openai.com/policies/privacy-policy',
  termsUse:
    '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 하고, 요청한 글을 찾고 읽고 새로 만들 수 있게 합니다. 글의 고치기와 지우기는 웹에서만 합니다.',
  termsDisconnect:
    '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정과 저장된 글은 남습니다. 이미 받은 접근 권한이 끝난 뒤에는 그 AI가 글을 읽거나 새로 만들 수 없습니다. 그 전에는 가능합니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
  guideLead:
    'Dev AI는 업무 방법을 안내하고, 연결한 AI가 그 방법으로 글을 찾고 읽고 새로 만들어요. 글을 고치고 지우는 일은 웹에서 해요. 필요한 부분부터 읽어 보세요.',
  guideWho:
    'Dev AI는 따로 여는 앱이 아니에요. 평소 쓰는 AI에 연결해 두면, 그 AI가 필요할 때 Dev AI에게 업무 방법을 물어보고 답을 참고해 일해요. 연결한 AI가 저장된 글을 찾아 읽거나 새로 만들기도 해요. 연결한 AI가 읽은 글을 그 AI가 다른 도구로 보내는 것은 서버가 막을 수 없어요.',
  guideRole:
    'Dev AI는 방법을 안내하고 글을 저장해요. 연결한 AI는 글을 찾고 읽고 새로 만들어요. 글을 고치거나 지우는 일은 웹에서 내가 해요.',
  connectRemove:
    'Claude 설정에서 Dev AI를 지우면 Claude가 더 이상 Dev AI 도구를 호출하지 않아요. 연결을 끊어도 저장된 글은 지워지지 않아요. 이 동작은 지금도 직접 할 수 있어요.',
};

const CANDIDATE_RETENTION_ROWS: string[][] = [
  [
    '글(제목, 본문), 카테고리, 글 사용량, 만든 시각과 고친 시각, 저장한 곳',
    '이용자가 지우거나 탈퇴 처리할 때까지 보관합니다. 글은 자동으로 사라지지 않습니다. 지운 뒤 운영 백업에는 최대 35일 남습니다.',
  ],
  [
    '글 요청 기록(같은 요청 중복 방지)',
    '24시간 뒤에는 새 요청으로 봅니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
  ],
  ['문서 허브 호출 횟수 기록', '[확인 중: 보관 기간]'],
  ['탈퇴 때 남기는 삭제 기록', '[확인 중: 보관 기간과 계정 번호 포함 여부]'],
];

// 확정 사실(RPL-633 v2): 탈퇴 뒤 5일(120시간) 안에 글을 지우고, 운영 백업은 최대 35일, 삭제 표시는 제목·본문 없이 40일 보관한다.
// 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지운다. 기존 가입자 재동의와 다른 사람 정보의 법적 근거는 결정 목록이며 [확인 중]으로 둔다.
// 처리방침 버전은 1.2다(extras.version). 1.1 본문과 공개 빌드 문구는 이 파일을 쓰지 않으므로 바뀌지 않는다.
const CANDIDATE_DELETE_ITEMS: string[] = [
  '문서를 웹에서 하나씩 지우면 화면에서 바로 볼 수 없게 되고, 문서 번호와 지운 시각만 담은 삭제 표시가 남습니다. 삭제 표시는 제목·본문 없이 40일 보관합니다. 지운 문서는 운영 백업에 최대 35일 남습니다. 백업을 되살리면, 되살아난 문서 가운데 이미 지운 것은 지운 기록을 보고 다시 지웁니다. 이 방법은 35일 안의 백업에서 작동합니다.',
  '지운 카테고리도 운영 백업에 최대 35일 남습니다.',
  '탈퇴가 처리되면 바로 글을 볼 수 없게 합니다. 글, 카테고리, 사용량은 탈퇴 처리한 날부터 5일(120시간) 안에 지웁니다. 지운 뒤 운영 백업에는 최대 35일 남을 수 있습니다. 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지웁니다.',
  '외부 AI 연결을 끊어도 글은 지워지지 않습니다.',
  '이용자가 글에 적은 다른 사람의 정보를 지우는 요청과 처리 방법은 [확인 중]입니다.',
  '처리방침이나 이용약관이 바뀌었을 때 기존 이용자에게 다시 동의를 받는지와 그 방법은 [확인 중]입니다.',
];

// 가이드·연결 화면은 이 함수를 직접 쓴다. 호출부의 스위치 비교가 같은 자리에서 접혀야 번들에서 빠진다.
export function hubCandidate(key: CopyKey): string {
  return CANDIDATE_COPY[key];
}

// 머리말 시행일은 법률 확인 상태 파일의 값이다. 아직 없으면 [확인 중]으로 남아 공개 전 검사가 막는다.
function hubEffectiveDate(): string {
  return DOCUMENT_HUB_LEGAL.effectiveDate ?? '[확인 중]';
}

// 문서 허브 처리방침 후보의 버전(RPL-633 v2). 공개된 1.1과 이전 버전 보기는 그대로 둔다.
export const HUB_PRIVACY_VERSION = '1.2';

// 1.1에서 1.2로 바뀐 점을 1.1과 같은 변경 전·후 방식으로 적는다(공개 1.1 문구는 그대로다).
const HUB_CHANGE_NOTE =
  '1.2에서 바뀐 점: 문서 허브 안내. 변경 전(1.1): 글 저장, 보관, 삭제, AI 연결에 대한 안내 없음. 변경 후(1.2): 저장하는 항목, 보관과 삭제 기간, AI 연결과 그 회사 정책 안내를 추가. 도구 안내 문장은 글 기능 항목을 따로 적도록 바꿈.';

export function buildHubPrivacyPolicy(fields: LegalOwnerFields): LegalDocument {
  const extras: PolicyExtras = {
    changeNote: HUB_CHANGE_NOTE,
    retentionRows: CANDIDATE_RETENTION_ROWS,
    deleteItems: CANDIDATE_DELETE_ITEMS,
    effectiveDate: hubEffectiveDate(),
    version: HUB_PRIVACY_VERSION,
  };
  return buildPrivacyPolicyWith(fields, CANDIDATE_COPY, extras);
}

export function buildHubTerms(fields: LegalOwnerFields): LegalDocument {
  return buildTermsWith(fields, CANDIDATE_COPY, hubEffectiveDate());
}
