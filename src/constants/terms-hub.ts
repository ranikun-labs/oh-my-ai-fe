// 이용약관 1.1(RPL-633). 1.0에 웹 글 저장을 더한 판이다.
// 게시는 이용약관 1.1 기록(TERMS_HUB_LEGAL, document-hub-legal.ts)으로 정하고 문서 허브 스위치와 무관하다. 기록이 확정되기 전에는 결과물에 들어가지 않는다. 처리방침 1.2와 시행일을 함께 두지 않는다.
// 지금 되는 일로는 웹에서 하는 일만 적는다. AI의 글 기능은 열린 뒤의 일로만 적는다.
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import {
  HUB_LEGAL_BLANK,
  hubEffectiveLabel,
  TERMS_HUB_LEGAL,
  type HubLegalRecord,
} from './document-hub-legal';
import type { LegalDocument } from './legal-document';
import type { LegalOwnerFields } from './legal-owner-fields';
import { buildTermsWith } from './terms';
import { TERMS_VERSION, TERMS_VERSION_HUB } from './terms-version';

export const HUB_TERMS_COPY = {
  termsUse:
    '① Dev AI는 이용자가 연결한 외부 AI에서 작업 절차 찾기, 절차 요약 보기, 보고서 형식 검사를 할 수 있게 합니다. 이용자는 웹의 문서 허브에서 글을 쓰고, 보고, 고치고, 지울 수 있습니다. AI 앱의 글 기능이 열린 뒤에는, 이용자가 AI 앱 연결에서 문서 권한을 따로 허용한 때에만 그 AI가 글을 찾아 읽거나 새로 만들 수 있습니다. 그때에도 글을 고치고 지우는 일은 웹에서만 합니다.',
  termsDisconnect:
    '① 외부 AI의 연결 설정에서 Dev AI를 끊을 수 있습니다. 이미 받은 접근 권한은 끊은 뒤에도 약 30분 동안 쓰일 수 있습니다. 연결을 끊어도 계정과 저장된 글은 남습니다. AI 앱의 글 기능이 열린 뒤에 문서 권한을 허용했다면, 그 AI는 이미 받은 접근 권한이 끝날 때까지 글을 읽거나 새로 만들 수 있습니다. 앱이 연결 종료를 알리지 않으면 연결 정보가 최대 약 90일 동안 유효할 수 있습니다. 걱정되면 문의해 주세요.',
} as const satisfies Partial<Record<CopyKey, string>>;

const CHANGE_NOTE =
  '1.1에서 바뀐 점과 이유: 웹에서 글을 저장하는 문서 허브를 더하면서 서비스와 연결 해제 설명을 고칩니다. 나머지 조항은 1.0과 같습니다.';
// 제7조 ②(불리하거나 중요한 변경은 직접 동의한 이용자에게만 적용)에 해당하는지는 법률 확인 결과로 정한다.
const EXISTING_USERS_NOTE = '[확인 중: 이미 가입한 이용자에게 1.1을 적용하는 방법]';

export function buildHubTerms(
  fields: LegalOwnerFields,
  legal: HubLegalRecord = TERMS_HUB_LEGAL,
): LegalDocument {
  const row = (label: string, key: keyof typeof HUB_TERMS_COPY) => [
    label,
    PUBLISHED_COPY[key],
    HUB_TERMS_COPY[key],
  ];
  return buildTermsWith(
    fields,
    { ...PUBLISHED_COPY, ...HUB_TERMS_COPY },
    {
      version: TERMS_VERSION_HUB,
      effectiveDate: hubEffectiveLabel(legal) ?? HUB_LEGAL_BLANK,
      noticeDate: legal.noticeDate ?? HUB_LEGAL_BLANK,
      intro: [
        { kind: 'text', text: CHANGE_NOTE },
        { kind: 'text', text: `시행일 전까지는 ${TERMS_VERSION}이 적용됩니다.` },
        { kind: 'text', text: EXISTING_USERS_NOTE },
        {
          kind: 'table',
          head: ['바뀐 조항', '변경 전 약관(1.0)', '변경 후 약관(1.1)'],
          rows: [row('제3조 제1항', 'termsUse'), row('제6조 제1항', 'termsDisconnect')],
        },
      ],
    },
  );
}

// 시행 전에 맨 위에 두는 지금 약관. 본문은 그대로 두고 예고가 있다는 말만 앞에 더한다.
export function withHubTermsNotice(current: LegalDocument, next: LegalDocument): LegalDocument {
  return {
    ...current,
    intro: [
      {
        kind: 'text',
        text: `지금은 버전 ${TERMS_VERSION}이 적용됩니다. 버전 ${TERMS_VERSION_HUB}(${next.meta.split(' · ')[0]})을 이 화면 아래에서 예고합니다.`,
      },
      ...current.intro,
    ],
  };
}
