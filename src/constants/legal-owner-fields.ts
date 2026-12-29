// 처리방침·이용약관에서 운영자가 직접 채우는 값. 이 파일 한 곳에서만 채운다(RPL-626).
// null은 아직 채우지 않은 칸이다. 처리방침·이용약관 본문에 직접 쓴 임시 값([130] 같은 표시)도 같은 검사가 막는다. 하나라도 비어 있으면 가입이 열린 운영 빌드가 실패한다(scripts/legal-fields-gate.ts).
// 추측한 값을 넣지 않는다. 계약·청구 화면 등에서 확인한 값만 넣는다. 비밀값은 넣지 않는다(공개 화면에 그대로 나온다).
export const LEGAL_OWNER_FIELD_LABELS = {
  effectiveDate: '시행일(처리방침·이용약관 공통, YYYY-MM-DD)',
  awsContractEntity: 'Amazon Web Services 계약 법인명',
  cloudflareContractName: 'Cloudflare 계약 업체(칸 전체)',
  mailboxProvider: '문의 메일함 업체와 계정 종류',
  cloudflareCountries: 'Cloudflare 처리 국가(칸 전체)',
  cloudflareRecipient: 'Cloudflare 받는 곳과 연락처(칸 전체)',
  mailboxCountry: '문의 메일함 처리 국가',
  mailboxRecipient: '문의 메일함 업체와 연락처',
  cloudflareRetention: 'Cloudflare 목적과 보관 기간(칸 전체)',
  cloudflareTransferBasis: 'Cloudflare 처리 근거(칸 전체)',
  mailboxTransferBasis: '문의 메일함 처리 근거',
} as const;

export type LegalOwnerFieldKey = keyof typeof LEGAL_OWNER_FIELD_LABELS;
export type LegalOwnerFields = Record<LegalOwnerFieldKey, string | null>;

export const LEGAL_OWNER_FIELDS: LegalOwnerFields = {
  // 가입을 여는 날과 같아야 한다. 여는 날이 바뀌면 이 값과 서버 약관 목록의 날짜를 함께 바꾼다.
  effectiveDate: '2026-12-24',
  awsContractEntity: 'Amazon Web Services Korea LLC',
  cloudflareContractName: 'Cloudflare, Inc.',
  mailboxProvider: 'Ranikun Labs 업무 전용 Gmail 계정',
  cloudflareCountries:
    '주로 미국과 유럽경제지역에 저장합니다. Cloudflare 그룹 회사가 있는 영국, 싱가포르, 호주, 독일, 포르투갈, 프랑스, 일본, 캐나다, 네덜란드, 아랍에미리트, 인도, 멕시코, 말레이시아, 스웨덴, 스위스에서도 지원 업무를 위해 처리될 수 있습니다. 접속 위치에 따라 그 밖의 나라에 있는 서버를 거칠 수 있습니다.',
  cloudflareRecipient:
    'Cloudflare, Inc. (101 Townsend St., San Francisco, CA 94107, USA), dpo@cloudflare.com',
  mailboxCountry:
    '미국을 비롯해 Google 서버가 있는 나라. Google은 전 세계에 서버를 두고 있어 저장하는 나라를 하나로 정해 알릴 수 없습니다.',
  mailboxRecipient:
    'Google LLC (1600 Amphitheatre Parkway, Mountain View, CA 94043, USA), googlekrsupport@google.com',
  cloudflareRetention:
    '웹 제공·보호, 메일 전달. Cloudflare와의 이용계약이 끝나거나, 맡긴 일에 더 이상 필요하지 않게 되는 때 중 먼저 오는 날까지',
  cloudflareTransferBasis:
    '계약 이행에 필요한 처리위탁·보관이며, 이 처리방침에 공개합니다(개인정보 보호법 제28조의8 제1항 제3호 가목).',
  mailboxTransferBasis:
    '이용계약을 맺거나 이행하는 과정에서 문의에 답하고 요청을 처리하는 데 필요한 보관이며, 이 처리방침에 공개합니다(개인정보 보호법 제28조의8 제1항 제3호 가목).',
};

// 방문 통계(Cloudflare Web Analytics) 문구 스위치. 실제 설정과 같게 둔다.
// true면 바닥글과 처리방침 9절에 문구가 나오고, false면 둘 다에서 빠진다.
// null은 실제 설정을 아직 확인하지 않은 상태다. 문구는 그대로 보이고, 가입이 열린 운영 빌드는 빈칸처럼 실패한다.
// 2026-12-23 실제 운영 화면(/, /login, /privacy)에서 통계 스크립트와 외부 요청이 없어 false로 정했다.
// Cloudflare 대시보드에서 통계를 켜려면 이 값을 먼저 true로 바꿔 문구와 함께 내보낸다.
export const VISIT_STATISTICS_ENABLED: boolean | null = false;

// 채우지 않은 칸 대신 화면에 보이는 말. 이 말을 값으로 넣어도 빈칸으로 본다.
export const LEGAL_BLANK_TEXT = '확인 중';

// 처리방침 1.1의 시행일(RPL-673). 이용약관 시행일과 따로 둔다.
// null은 아직 정하지 않은 칸이다. 날짜를 추측해 넣지 않는다. 1.1 화면은 시행 전 예고로 먼저 게시할 수 있고,
// 적용 버전(1.0 → 1.1)은 이 날짜 당일 한국 시간 0시부터 바뀐다. 가입을 켠 빌드는 이 값이 비었거나 형식이 틀리거나 미래면 빌드가 실패한다.
export const EMAIL_PRIVACY_EFFECTIVE_DATE: string | null = '2026-12-30';
// 처리방침 1.1의 변경 안내일(게시일, RPL-673). 시행일 옆에 적어 시행 전과 후 모두 보이게 한다. 표준 지침 제21조의 "변경 및 시행의 시기" 공개용.
export const EMAIL_PRIVACY_NOTICE_DATE = '2026-12-29';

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
export function isCalendarDate(value: string): boolean {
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

// 값 하나가 칸 전체를 대신한다. 비어 있는 동안에만 지금 아는 내용(whileBlank)을 보인다. 다른 문장과 이어 붙이지 않아 말이 겹치지 않는다.
export function legalFieldCell(
  fields: LegalOwnerFields,
  key: LegalOwnerFieldKey,
  whileBlank: string,
): string {
  return isUnfilled(fields, key) ? whileBlank : legalFieldText(fields, key);
}

export function legalFieldText(fields: LegalOwnerFields, key: LegalOwnerFieldKey): string {
  const value = fields[key];
  return value === null || isUnfilled(fields, key) ? LEGAL_BLANK_TEXT : value.trim();
}
