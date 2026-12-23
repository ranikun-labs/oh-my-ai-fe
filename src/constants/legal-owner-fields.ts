// 처리방침·이용약관에서 운영자가 직접 채우는 값. 이 파일 한 곳에서만 채운다(RPL-626).
// null은 아직 채우지 않은 칸이다. 처리방침·이용약관 본문에 직접 쓴 임시 값([130] 같은 표시)도 같은 검사가 막는다. 하나라도 비어 있으면 가입이 열린 운영 빌드가 실패한다(scripts/legal-fields-gate.ts).
// 추측한 값을 넣지 않는다. 계약·청구 화면 등에서 확인한 값만 넣는다. 비밀값은 넣지 않는다(공개 화면에 그대로 나온다).
export const LEGAL_OWNER_FIELD_LABELS = {
  effectiveDate: '시행일(처리방침·이용약관 공통, YYYY-MM-DD)',
  awsContractEntity: 'Amazon Web Services 계약 법인명',
  cloudflareContractName: 'Cloudflare 계약 명의',
  mailboxProvider: '문의 메일함 업체',
  cloudflareCountries: 'Cloudflare 처리 국가 목록',
  mailboxCountry: '문의 메일함 처리 국가',
  mailboxRecipient: '문의 메일함 업체와 연락처',
  cloudflareRetention: 'Cloudflare 보관 기간',
  mailboxTransferBasis: '문의 메일함 처리 근거',
} as const;

export type LegalOwnerFieldKey = keyof typeof LEGAL_OWNER_FIELD_LABELS;
export type LegalOwnerFields = Record<LegalOwnerFieldKey, string | null>;

export const LEGAL_OWNER_FIELDS: LegalOwnerFields = {
  effectiveDate: null,
  awsContractEntity: 'Amazon Web Services Korea LLC',
  cloudflareContractName: null,
  mailboxProvider: null,
  cloudflareCountries: null,
  mailboxCountry: null,
  mailboxRecipient: null,
  cloudflareRetention: null,
  mailboxTransferBasis: null,
};

// 방문 통계(Cloudflare Web Analytics) 문구 스위치. 실제 설정과 같게 둔다.
// true면 바닥글과 처리방침 9절에 문구가 나오고, false면 둘 다에서 빠진다.
// null은 실제 설정을 아직 확인하지 않은 상태다. 문구는 그대로 보이고, 가입이 열린 운영 빌드는 빈칸처럼 실패한다.
// 2026-12-23 실제 운영 화면(/, /login, /privacy)에서 통계 스크립트와 외부 요청이 없어 false로 정했다.
// Cloudflare 대시보드에서 통계를 켜려면 이 값을 먼저 true로 바꿔 문구와 함께 내보낸다.
export const VISIT_STATISTICS_ENABLED: boolean | null = false;

// 채우지 않은 칸 대신 화면에 보이는 말. 이 말을 값으로 넣어도 빈칸으로 본다.
export const LEGAL_BLANK_TEXT = '확인 중';

// 공백과 보이지 않는 문자. 임시 표현 사이에 끼워 넣어도 걸리도록 비교 전에 지운다.
const INVISIBLE = /[\s\p{C}\p{Default_Ignorable_Code_Point}]/gu;
const PLACEHOLDER = /확인중|확인필요|미정|준비중|tbd|todo|\[확인/;

function isBlank(value: string | null): boolean {
  if (value === null) return true;
  const compact = value.normalize('NFKC').replace(INVISIBLE, '').toLowerCase();
  // 글자나 숫자가 하나도 없으면('', '-', '…') 빈칸이다.
  return !/[\p{L}\p{N}]/u.test(compact) || PLACEHOLDER.test(compact);
}

// 달력에 실제로 있는 YYYY-MM-DD만 시행일로 받는다(2026-02-30 같은 값은 거부).
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isUnfilled(fields: LegalOwnerFields, key: LegalOwnerFieldKey): boolean {
  const value = fields[key];
  if (value === null || isBlank(value)) return true;
  return key === 'effectiveDate' && !isCalendarDate(value.trim());
}

export function listBlankLegalFields(fields: LegalOwnerFields): LegalOwnerFieldKey[] {
  return (Object.keys(LEGAL_OWNER_FIELD_LABELS) as LegalOwnerFieldKey[]).filter((key) =>
    isUnfilled(fields, key),
  );
}

// 다른 말 뒤에 이어 쓰는 칸. 비어 있으면 무엇을 확인 중인지 함께 보인다.
export function legalFieldNote(
  fields: LegalOwnerFields,
  key: LegalOwnerFieldKey,
  what: string,
): string {
  return isUnfilled(fields, key) ? `(${what} ${LEGAL_BLANK_TEXT})` : legalFieldText(fields, key);
}

export function legalFieldText(fields: LegalOwnerFields, key: LegalOwnerFieldKey): string {
  const value = fields[key];
  return value === null || isUnfilled(fields, key) ? LEGAL_BLANK_TEXT : value.trim();
}
