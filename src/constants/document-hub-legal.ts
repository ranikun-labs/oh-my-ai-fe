// 문서 허브 법률 기록(RPL-633). 값은 운영자가 정한다. 법률 자문 결과를 뜻하지 않는다.
import { EMAIL_PRIVACY_EFFECTIVE_DATE, isCalendarDate } from './legal-owner-fields';

// 처리방침 1.2 본문의 값을 운영자가 정했는지. false면 1.2 본문이 결과물에서 통째로 빠진다(scripts/check-hub-off-bundle.mjs).
export const HUB_PRIVACY_OWNER_FIXED: boolean = true;
// 이용약관 1.1 본문의 값을 운영자가 정했는지. 이번에는 게시하지 않으므로 false다.
export const HUB_TERMS_OWNER_FIXED: boolean = false;

// 본문에 쓰는 기간. fixed는 운영자가 정한 값이라는 뜻이다. false면 본문에 숫자 대신 [확인 중]이 나와 빌드 검사에 걸린다.
export interface LegalPeriod {
  days: number;
  fixed: boolean;
}

export interface HubLegalRecord {
  // 이 문서의 본문 값을 운영자가 정했는지.
  ownerFixed: boolean;
  // 시행일(YYYY-MM-DD, 한국 시간)과 시행 시각(HH:mm, 한국 시간). 이 시각부터 적용된다.
  effectiveDate: string | null;
  effectiveTime: string | null;
  // 변경 안내일(YYYY-MM-DD, 한국 시간)
  noticeDate: string | null;
  periods: {
    // 운영 백업에 남는 최대 기간
    backup: LegalPeriod;
    // 탈퇴 처리 뒤 글을 지우는 기한
    withdrawal: LegalPeriod;
    // 지운 글의 삭제 표시를 두는 기간
    deletionMark: LegalPeriod;
  };
}

// 처리방침 1.2 기록. 시행은 2026-12-30 18:00 KST다(운영자 결정). 기간 값은 운영자가 정한 값이다.
// 근거: 백업 35일과 삭제 표시 40일은 문서 허브 계약 10.0절과 구현 상수(platform-services DocumentHubItems), 탈퇴 5일은 계약 10.0절의 120시간 기한이다.
export const PRIVACY_HUB_LEGAL: HubLegalRecord = {
  ownerFixed: HUB_PRIVACY_OWNER_FIXED,
  effectiveDate: '2026-12-30',
  effectiveTime: '18:00',
  noticeDate: '2026-12-30',
  periods: {
    backup: { days: 35, fixed: true },
    withdrawal: { days: 5, fixed: true },
    deletionMark: { days: 40, fixed: true },
  },
};

// 이용약관 1.1 기록. 날짜가 없으므로 게시되지 않는다. 기간 값은 처리방침과 같은 값을 쓴다.
export const TERMS_HUB_LEGAL: HubLegalRecord = {
  ownerFixed: HUB_TERMS_OWNER_FIXED,
  effectiveDate: null,
  effectiveTime: null,
  noticeDate: null,
  periods: PRIVACY_HUB_LEGAL.periods,
};

// 정하지 않은 날짜 대신 본문에 넣는 임시 값. 대괄호가 있어 빌드 검사가 막는다.
export const HUB_LEGAL_BLANK = '[확인 중]';

const DAY_MS = 86_400_000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// 한국 시간 시각의 epoch 밀리초. 값이 없거나 잘못되면 null.
export function hubEffectiveAt(legal: HubLegalRecord): number | null {
  const { effectiveDate: date, effectiveTime: time } = legal;
  if (date === null || time === null || !isCalendarDate(date) || !TIME_PATTERN.test(time))
    return null;
  const at = Date.parse(`${date}T${time}:00+09:00`);
  return Number.isNaN(at) ? null : at;
}

// 본문과 화면에 쓰는 시행 표기. 예: "2026-12-30 18:00". 값이 없으면 null.
export function hubEffectiveLabel(legal: HubLegalRecord): string | null {
  if (hubEffectiveAt(legal) === null) return null;
  return `${legal.effectiveDate} ${legal.effectiveTime}`;
}

interface HubRules {
  // 안내일과 시행일 사이의 최소 일수. 0이면 같은 날도 된다.
  minNoticeDays: number;
  // 바로 앞 버전의 시행일(YYYY-MM-DD). 있으면 이 날 0시보다 뒤에 시행해야 하고, 안내일은 이 날보다 앞설 수 없다.
  previousDate: string | null;
}

function hubLegalProblems(legal: HubLegalRecord, rules: HubRules): string[] {
  const { effectiveDate: date, noticeDate: notice, periods } = legal;
  const problems: string[] = [];
  if (legal.ownerFixed !== true) problems.push('ownerFixed');
  const at = hubEffectiveAt(legal);
  if (at === null) problems.push('effectiveDate/effectiveTime');
  else if (rules.previousDate !== null) {
    if (!isCalendarDate(rules.previousDate)) problems.push('previousDate');
    else if (at <= Date.parse(`${rules.previousDate}T00:00:00+09:00`))
      problems.push('effectiveDate(앞 버전 시행 뒤여야 함)');
  }
  if (notice === null || !isCalendarDate(notice)) problems.push('noticeDate');
  else if (date !== null && notice > date) problems.push('noticeDate(시행일보다 늦을 수 없음)');
  else if (date !== null && (Date.parse(date) - Date.parse(notice)) / DAY_MS < rules.minNoticeDays)
    problems.push(`noticeDate(시행일 ${rules.minNoticeDays}일 전까지 안내해야 함)`);
  else if (rules.previousDate !== null && notice < rules.previousDate)
    problems.push('noticeDate(앞 버전 시행일보다 앞설 수 없음)');
  for (const [name, period] of Object.entries(periods))
    if (period.fixed !== true) problems.push(`periods.${name}`);
  return problems;
}

// 처리방침 1.2 게시 가능 여부. 안내일은 시행일 당일까지 가능하고 1.1 시행일보다 앞설 수 없다.
export function hubPrivacyProblems(legal: HubLegalRecord = PRIVACY_HUB_LEGAL): string[] {
  return hubLegalProblems(legal, { minNoticeDays: 0, previousDate: EMAIL_PRIVACY_EFFECTIVE_DATE });
}

export function hubPrivacyPublished(legal: HubLegalRecord = PRIVACY_HUB_LEGAL): boolean {
  return hubPrivacyProblems(legal).length === 0;
}

// 이용약관 1.1 게시 가능 여부. 약관 제7조 ①에 따라 시행일 7일 전까지 안내해야 한다.
export function hubTermsProblems(legal: HubLegalRecord = TERMS_HUB_LEGAL): string[] {
  return hubLegalProblems(legal, { minNoticeDays: 7, previousDate: null });
}

export function hubTermsPublished(legal: HubLegalRecord = TERMS_HUB_LEGAL): boolean {
  return hubTermsProblems(legal).length === 0;
}

// 확정 전 기간은 숫자를 내보이지 않는다. 대괄호 표시를 빌드 검사가 막는다(legal-document.ts).
export function legalPeriodText(period: LegalPeriod): string {
  return period.fixed ? `${period.days}일` : HUB_LEGAL_BLANK;
}
