// 문서 허브 공개 후보 문구(RPL-633) 가운데 이용약관, 가이드, 연결 화면. 스위치가 켜진 빌드에서만 이 파일을 참조한다.
// 처리방침 1.2는 스위치와 무관하므로 privacy-policy-hub.ts에 따로 둔다.
// 호출부는 import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true' 를 그 자리에서 비교해 고른다.
// 스위치가 꺼진 빌드에서는 그 가지가 통째로 빠져 이 모듈도 번들에 들어가지 않는다(번들 검사: scripts/check-hub-off-bundle.mjs).
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import { DOCUMENT_HUB_LEGAL, HUB_LEGAL_BLANK } from './document-hub-legal';
import type { LegalDocument } from './legal-document';
import type { LegalOwnerFields } from './legal-owner-fields';
import { buildTermsWith } from './terms';

export { buildHubPrivacyPolicy } from './privacy-policy-hub';

export const CANDIDATE_COPY = {
  termsUse:
    '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 하고, 요청한 글을 찾고 읽고 새로 만들 수 있게 합니다. 글의 고치기와 지우기는 웹에서만 합니다.',
  termsDisconnect:
    '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정과 저장된 글은 남습니다. 이미 받은 접근 권한이 끝난 뒤에는 그 AI가 글을 읽거나 새로 만들 수 없습니다. 그 전에는 가능합니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
  guideLead:
    'Dev AI는 업무 방법을 안내하고, 실제 작업은 연결한 AI가 해요. 글은 웹에서 쓰고 고치고 지워요. 필요한 부분부터 읽어 보세요.',
  guideWho:
    'Dev AI는 따로 여는 앱이 아니에요. 평소 쓰는 AI에 연결해 두면, 그 AI가 필요할 때 Dev AI에게 업무 방법을 물어보고 답을 참고해 일해요. AI 앱의 글 기능이 열린 뒤부터는, 연결에서 문서 권한을 따로 허용한 때에만 그 AI가 저장된 글을 찾아 읽거나 새로 만들 수 있어요. 그때 AI가 읽은 글을 그 AI가 다른 도구로 보내는 것은 서버가 막을 수 없어요.',
  guideRole:
    'Dev AI는 방법을 안내하고 글을 저장해요. 글을 쓰고 고치고 지우는 일은 웹에서 내가 해요. 연결한 AI는 글 기능이 열린 뒤, 내가 문서 권한을 따로 허용한 때에만 글을 찾고 읽고 새로 만들 수 있어요.',
  connectRemove:
    'Claude 설정에서 Dev AI를 지우면 Claude가 더 이상 Dev AI 도구를 호출하지 않아요. 연결을 끊어도 저장된 글은 지워지지 않아요. 이 동작은 지금도 직접 할 수 있어요.',
} as const satisfies Partial<Record<CopyKey, string>>;

// 가이드·연결 화면은 이 함수를 직접 쓴다. 호출부의 스위치 비교가 같은 자리에서 접혀야 번들에서 빠진다.
export function hubCandidate(key: keyof typeof CANDIDATE_COPY): string {
  return CANDIDATE_COPY[key];
}

// 머리말 시행일은 법률 확인 기록의 값이다. 아직 없으면 [확인 중]으로 남아 공개 전 검사가 막는다.
export function buildHubTerms(fields: LegalOwnerFields): LegalDocument {
  return buildTermsWith(
    fields,
    { ...PUBLISHED_COPY, ...CANDIDATE_COPY },
    DOCUMENT_HUB_LEGAL.effectiveDate ?? HUB_LEGAL_BLANK,
  );
}
