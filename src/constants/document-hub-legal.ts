// 처리방침 1.2, 이용약관 1.1, 문서 허브 공개의 법률 확인 기록(RPL-633). 법률 확인이 끝나면 이 파일에서만 바꾼다.
// 처리방침 1.2와 이용약관 1.1은 이 기록으로 함께 게시하고, 문서 허브는 시행일부터의 빌드가 연다. 아래가 모두 채워져야 화면에 나오고, 일부만 채운 운영 빌드는 실패한다(scripts/document-hub-gate.ts).
// 게시 뒤 시행일 한국 시간 0시부터 가입 요청이 1.2를 보낸다. 같은 때 서버의 PLATFORM_IDENTITY_DEVAIAUTH_PRIVACYNOTICEVERSION도 1.2로 바꿔야 가입이 409로 막히지 않는다.
// 약관은 시행일 전에 서버의 PLATFORM_IDENTITY_DEVAIAUTH_TERMS 목록에 1.1을 같은 시행일로 더해 두면 서버가 스스로 바뀐다(docs/deploy/cloudflare.md).
// 지금은 모두 확정 전이다. 추측한 날짜나 확인 완료 표시를 넣지 않는다.
import { EMAIL_PRIVACY_EFFECTIVE_DATE, isCalendarDate } from './legal-owner-fields';

// 법률 확인 완료 여부. 빌드가 이 값을 상수로 접어, 확정 전에는 1.2 본문이 결과물에서 통째로 빠진다(scripts/check-hub-off-bundle.mjs).
export const HUB_LEGAL_REVIEWED: boolean = false;

// 본문에 쓰는 기간. confirmed는 법률 확인을 받은 값이라는 뜻이다. false면 본문에 숫자 대신 [확인 중]이 나와 빌드 검사에 걸린다.
export interface LegalPeriod {
  days: number;
  confirmed: boolean;
}

export interface HubLegalRecord {
  reviewed: boolean;
  // 처리방침 1.2와 이용약관 1.1이 함께 쓰는 시행일과 변경 안내일(YYYY-MM-DD, 한국 시간). 시행일 0시부터 적용된다.
  effectiveDate: string | null;
  noticeDate: string | null;
  periods: {
    // 운영 백업에 남는 최대 기간
    backup: LegalPeriod;
    // 탈퇴 처리 뒤 글을 지우는 기한. 확정 전에는 약속으로 적지 않으므로 본문에 숫자를 쓰지 않는다. 확정하면 privacy-policy-hub.ts의 문장도 함께 고친다.
    withdrawal: LegalPeriod;
    // 지운 글의 삭제 표시를 두는 기간
    deletionMark: LegalPeriod;
  };
}

// 35일, 5일, 40일은 법률 확인 전 잠정값이다(문서 허브 계약 13.1절).
export const DOCUMENT_HUB_LEGAL: HubLegalRecord = {
  reviewed: HUB_LEGAL_REVIEWED,
  effectiveDate: null,
  noticeDate: null,
  periods: {
    backup: { days: 35, confirmed: false },
    withdrawal: { days: 5, confirmed: false },
    deletionMark: { days: 40, confirmed: false },
  },
};

// 정하지 않은 날짜 대신 본문에 넣는 임시 값. 대괄호가 있어 빌드 검사가 막는다.
export const HUB_LEGAL_BLANK = '[확인 중]';

// 이용약관 제7조 ①이 약속한 최소 고지 기간. 불리하거나 중요한 변경이면 30일이며, 어느 쪽인지는 법률 확인으로 정해 날짜에 반영한다.
const MIN_NOTICE_DAYS = 7;
const DAY_MS = 86_400_000;

// 새 처리방침과 약관을 게시하지 못하는 이유. 비어 있으면 게시할 수 있다. 화면, 가입 요청 버전, 빌드 검사가 이 함수 하나를 쓴다.
export function hubLegalProblems(legal: HubLegalRecord = DOCUMENT_HUB_LEGAL): string[] {
  const { effectiveDate: date, noticeDate: notice, periods } = legal;
  const previous = EMAIL_PRIVACY_EFFECTIVE_DATE;
  const problems: string[] = [];
  if (legal.reviewed !== true) problems.push('reviewed');
  if (date === null || !isCalendarDate(date)) problems.push('effectiveDate');
  // 1.1이 먼저 시행돼 있어야 한다. 1.2가 같은 날이거나 앞서면 이전 버전 안내가 틀린다.
  else if (previous === null || !isCalendarDate(previous) || date <= previous)
    problems.push('effectiveDate(1.1 시행일보다 뒤여야 함)');
  if (notice === null || !isCalendarDate(notice)) problems.push('noticeDate');
  else if (date !== null && notice > date) problems.push('noticeDate(시행일보다 늦을 수 없음)');
  else if (date !== null && (Date.parse(date) - Date.parse(notice)) / DAY_MS < MIN_NOTICE_DAYS)
    problems.push('noticeDate(약관 제7조: 시행일 7일 전까지 안내해야 함)');
  for (const [name, period] of Object.entries(periods))
    if (period.confirmed !== true) problems.push(`periods.${name}`);
  return problems;
}

export function hubPrivacyPublished(legal: HubLegalRecord = DOCUMENT_HUB_LEGAL): boolean {
  return hubLegalProblems(legal).length === 0;
}

// 확정 전 기간은 숫자를 내보이지 않는다. 대괄호 표시를 빌드 검사가 막는다(legal-document.ts).
export function legalPeriodText(period: LegalPeriod): string {
  return period.confirmed ? `${period.days}일` : HUB_LEGAL_BLANK;
}
