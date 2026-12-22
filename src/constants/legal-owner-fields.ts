// 처리방침·이용약관에서 운영자가 직접 채우는 값. 이 파일 한 곳에서만 채운다(RPL-626).
// null은 아직 채우지 않은 칸이다. 하나라도 비어 있으면 가입이 열린 운영 빌드가 실패한다(scripts/legal-fields-gate.ts).
// 추측한 값을 넣지 않는다. 계약·청구 화면 등에서 확인한 값만 넣는다. 비밀값은 넣지 않는다(공개 화면에 그대로 나온다).
export const LEGAL_OWNER_FIELD_LABELS = {
  effectiveDate: '시행일(처리방침·이용약관 공통)',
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
  awsContractEntity: null,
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
export const VISIT_STATISTICS_ENABLED: boolean = true;

// 채우지 않은 칸 대신 화면에 보이는 말. 이 말을 값으로 넣어도 빈칸으로 본다.
export const LEGAL_BLANK_TEXT = '확인 중';

function isBlank(value: string | null): boolean {
  return value === null || value.trim() === '' || /확인 중|\[확인/.test(value);
}

export function listBlankLegalFields(fields: LegalOwnerFields): LegalOwnerFieldKey[] {
  return (Object.keys(LEGAL_OWNER_FIELD_LABELS) as LegalOwnerFieldKey[]).filter((key) =>
    isBlank(fields[key]),
  );
}

export function legalFieldText(fields: LegalOwnerFields, key: LegalOwnerFieldKey): string {
  const value = fields[key];
  return value === null || isBlank(value) ? LEGAL_BLANK_TEXT : value.trim();
}
