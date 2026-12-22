import {
  E2E_MOCK_MODE,
  E2E_MOCK_OUT_DIR,
  findLegalGateError,
} from '../../scripts/legal-fields-gate';
import {
  LEGAL_OWNER_FIELDS,
  LEGAL_OWNER_FIELD_LABELS,
  legalFieldText,
  listBlankLegalFields,
  type LegalOwnerFieldKey,
  type LegalOwnerFields,
} from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';
import { buildTerms } from '@/constants/terms';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

const KEYS = Object.keys(LEGAL_OWNER_FIELD_LABELS) as LegalOwnerFieldKey[];
const FILLED = Object.fromEntries(KEYS.map((key) => [key, `합성값-${key}`])) as LegalOwnerFields;
const base = { apiOrigin: APPROVED_BETA_API_ORIGIN, mode: 'production', root: '/r' };

describe('가입이 열린 운영 빌드의 빈칸 검사', () => {
  it.each(KEYS)('%s 한 칸만 비어도 막고 그 칸 이름을 알려 준다', (key) => {
    for (const blank of [null, '', '  ', '확인 중', '[확인: 값]']) {
      const error = findLegalGateError({
        ...base,
        outDir: 'dist',
        fields: { ...FILLED, [key]: blank },
      });
      expect(error).toContain(key);
      expect(error).toContain('1개');
    }
  });

  it('모두 채우면 통과하고, 가입이 닫힌 빌드는 빈칸이 있어도 통과한다', () => {
    expect(findLegalGateError({ ...base, outDir: 'dist', fields: FILLED })).toBeNull();
    const fields = { ...FILLED, effectiveDate: null };
    for (const apiOrigin of [null, '', 'https://other.example.test'])
      expect(findLegalGateError({ ...base, apiOrigin, outDir: 'dist', fields })).toBeNull();
  });

  it('시험용 예외는 정해진 모드와 임시 폴더가 함께 맞을 때만 적용한다', () => {
    const fields = { ...FILLED, effectiveDate: null };
    const run = (mode: string, outDir: string) =>
      findLegalGateError({ ...base, mode, outDir, fields });
    expect(run(E2E_MOCK_MODE, E2E_MOCK_OUT_DIR)).toBeNull();
    expect(run(E2E_MOCK_MODE, 'dist')).not.toBeNull();
    expect(run(E2E_MOCK_MODE, `${E2E_MOCK_OUT_DIR}/../../../dist`)).not.toBeNull();
    expect(run('production', E2E_MOCK_OUT_DIR)).not.toBeNull();
  });
});

describe('운영자가 채우는 값', () => {
  it('모든 칸이 처리방침이나 이용약관에 실제로 쓰인다', () => {
    const text = JSON.stringify([buildPrivacyPolicy(FILLED), buildTerms(FILLED)]);
    for (const key of KEYS) expect(text).toContain(`합성값-${key}`);
    expect(text).not.toMatch(/확인 중|\[확인|null|undefined/);
  });

  it('빈칸은 화면에 확인 중으로 나온다', () => {
    const fields = { ...FILLED, effectiveDate: null };
    expect(listBlankLegalFields(fields)).toEqual(['effectiveDate']);
    expect(legalFieldText(fields, 'effectiveDate')).toBe('확인 중');
    expect(buildTerms(fields).meta).toContain('시행일: 확인 중');
  });

  it('저장소의 값 목록과 이름 목록이 같다', () => {
    expect(Object.keys(LEGAL_OWNER_FIELDS)).toEqual(KEYS);
  });
});
