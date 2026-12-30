import {
  E2E_MOCK_MODE,
  E2E_MOCK_OUT_DIR,
  E2E_MOCK_SSR_OUT_DIR,
  findGoogleGateError,
  findLegalGateError,
  SIGNUP_NOTICE_DOCUMENT,
} from '../../scripts/legal-fields-gate';
import packageJson from '../../package.json?raw';
import prerenderScript from '../../scripts/prerender.mjs?raw';
import { GOOGLE_SIGNUP_ENFORCED_BY_SERVER } from '@/constants/google-server-check';
import { listDocumentPlaceholders, type LegalDocument } from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  LEGAL_OWNER_FIELD_LABELS,
  legalFieldText,
  listBlankLegalFields,
  VISIT_STATISTICS_ENABLED,
  type LegalOwnerFieldKey,
  type LegalOwnerFields,
} from '@/constants/legal-owner-fields';
import { SERVER_LOG_RETENTION } from '@/constants/legal-periods';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';
import { GOOGLE_SIGNUP_NOTICE_ITEMS } from '@/constants/signup-notice';
import { buildTerms } from '@/constants/terms';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

const KEYS = Object.keys(LEGAL_OWNER_FIELD_LABELS) as LegalOwnerFieldKey[];
const FILLED = {
  ...Object.fromEntries(KEYS.map((key) => [key, `합성값-${key}`])),
  effectiveDate: '2030-01-31',
} as LegalOwnerFields;
const base = {
  apiOrigin: APPROVED_BETA_API_ORIGIN,
  mode: 'production',
  root: '/r',
  visitStatistics: false as boolean | null,
  documents: [buildTerms(FILLED)] as LegalDocument[],
};
// 문서의 모든 글에서 대괄호를 뺀 확정본.
const confirmed = (doc: LegalDocument) =>
  JSON.parse(JSON.stringify(doc).replace(/\[(\d+)\](?=일)/g, '$1')) as LegalDocument;

describe('가입이 열린 운영 빌드의 빈칸 검사', () => {
  it.each(KEYS)('%s 한 칸만 비어도 막고 그 칸 이름을 알려 준다', (key) => {
    for (const blank of [
      null,
      '',
      '  ',
      '\u200b',
      '\u3164',
      '-',
      '—',
      '확인 중',
      '확인중',
      '확\u200b인 중',
      '확인\u00a0필요',
      '미정',
      '준비 중',
      'TBD',
      't b d',
      'todo: 채우기',
      '[확인: 값]',
    ]) {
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

  it('시행일은 달력에 있는 YYYY-MM-DD만 받는다', () => {
    const run = (effectiveDate: string) =>
      findLegalGateError({ ...base, outDir: 'dist', fields: { ...FILLED, effectiveDate } });
    for (const good of ['2026-12-24', '2028-02-29', ' 2026-12-24 ']) expect(run(good)).toBeNull();
    for (const bad of ['2026-02-30', '2027-02-29', '2026-13-01', '게시일', '2026-1-2', '20261224'])
      expect(run(bad)).toContain('effectiveDate');
  });

  it('방문 통계 설정을 확인하지 않았으면 막고, true와 false는 통과한다', () => {
    const run = (visitStatistics: boolean | null, apiOrigin: string | null = base.apiOrigin) =>
      findLegalGateError({ ...base, outDir: 'dist', fields: FILLED, visitStatistics, apiOrigin });
    expect(run(null)).toContain('VISIT_STATISTICS_ENABLED');
    expect(run(true)).toBeNull();
    expect(run(false)).toBeNull();
    expect(run(null, null)).toBeNull();
  });

  it('시험용 예외는 정해진 모드와 임시 폴더가 함께 맞을 때만 적용한다', () => {
    const fields = { ...FILLED, effectiveDate: null };
    const run = (mode: string, outDir: string) =>
      findLegalGateError({ ...base, mode, outDir, fields });
    expect(run(E2E_MOCK_MODE, E2E_MOCK_OUT_DIR)).toBeNull();
    expect(run(E2E_MOCK_MODE, E2E_MOCK_SSR_OUT_DIR)).toBeNull();
    expect(run(E2E_MOCK_MODE, 'dist')).not.toBeNull();
    expect(run(E2E_MOCK_MODE, 'dist-ssr')).not.toBeNull();
    expect(run(E2E_MOCK_MODE, `${E2E_MOCK_OUT_DIR}/../../../dist`)).not.toBeNull();
    expect(run('production', E2E_MOCK_OUT_DIR)).not.toBeNull();
  });
});

describe('가입이 열린 운영 빌드의 본문 임시 값 검사', () => {
  const run = (documents: LegalDocument[], over = {}) =>
    findLegalGateError({ ...base, outDir: 'dist', fields: FILLED, documents, ...over });
  const withText = (text: string): LegalDocument => ({
    title: '합성 문서',
    meta: '',
    intro: [],
    sections: [
      { title: '1', blocks: [{ kind: 'table', head: ['기간'], rows: [['계정', text]] }] },
      { title: '2', blocks: [{ kind: 'list', items: ['확정된 문장'] }] },
    ],
  });

  it('임시 값을 넣으면 막고 빼면 통과한다', () => {
    for (const bad of [
      '최대 [130]일',
      '최대 [ 130 ]일',
      '최대 [130일]',
      '최대 ［１３０］일',
      '최대 [\u200b130]일',
      '[확인: 업체]',
      '[확인 필요]',
      '[미정]',
      '[TBD]',
      '[약 130]일',
      '[]',
      '최대 130]일',
      '최대 [130일',
      '【130】일',
      '〔130〕일',
      '﹝130﹞일',
    ]) {
      expect(run([withText(bad)]), bad).toContain('[legal-placeholders]');
    }
    for (const good of ['최대 130일', '제15조(동의) 제1항 제4호', '확인한 뒤 처리합니다'])
      expect(run([withText(good)]), good).toBeNull();
  });

  it('처리방침과 이용약관은 대괄호를 뺀 확정본만 통과한다', () => {
    const documents = [buildPrivacyPolicy(FILLED), buildTerms(FILLED)];
    expect(run(documents.map(confirmed))).toBeNull();
    const left = documents.flatMap(listDocumentPlaceholders);
    expect(run(documents) !== null).toBe(left.length > 0);
    for (const [index, doc] of documents.map(confirmed).entries()) {
      const broken = structuredClone(documents.map(confirmed));
      broken[index].sections.at(-1)!.blocks.push({ kind: 'text', text: '최대 [130]일' });
      expect(run(broken)).toContain(`${doc.title}: [130]`);
      expect(run(broken)).toContain('법률 검토로 값을 확정한 기록을 남긴 뒤');
    }
  });

  it('가입이 닫힌 빌드와 시험용 빌드는 통과한다', () => {
    const documents = [withText('최대 [130]일')];
    expect(run(documents, { apiOrigin: null })).toBeNull();
    expect(run(documents, { mode: E2E_MOCK_MODE, outDir: E2E_MOCK_OUT_DIR })).toBeNull();
  });
});

describe('승인된 주소와 빌드 검사', () => {
  it('승인된 주소가 없는 빌드는 빈칸과 임시 값이 있어도 통과하고, 있으면 막는다', () => {
    const blank = {
      ...base,
      outDir: 'dist',
      fields: { ...FILLED, effectiveDate: null },
      visitStatistics: null,
      documents: [buildPrivacyPolicy(LEGAL_OWNER_FIELDS)],
    };
    for (const apiOrigin of [null, '', 'https://other.example.test', `${base.apiOrigin}/`])
      expect(findLegalGateError({ ...blank, apiOrigin })).toBeNull();
    expect(findLegalGateError(blank)).toContain('effectiveDate');
  });

  it('가입 안내의 접속 기록 보관 기간은 처리방침과 같은 값이고, 잠정값이면 함께 막는다', () => {
    const notice = JSON.stringify(SIGNUP_NOTICE_DOCUMENT);
    for (const item of GOOGLE_SIGNUP_NOTICE_ITEMS) expect(notice).toContain(item.text);
    expect(notice).toContain(`최대 ${SERVER_LOG_RETENTION}`);
    expect(JSON.stringify(buildPrivacyPolicy(FILLED))).toContain(`최대 ${SERVER_LOG_RETENTION}`);
    const error = findLegalGateError({
      ...base,
      outDir: 'dist',
      fields: FILLED,
      documents: [SIGNUP_NOTICE_DOCUMENT],
    });
    expect(error !== null).toBe(SERVER_LOG_RETENTION.includes('['));
  });
});

describe('화면 시험용 빌드 명령', () => {
  it('정해진 임시 폴더만 쓰고 dist를 건드리지 않는다', () => {
    const command = (JSON.parse(packageJson) as { scripts: Record<string, string> }).scripts[
      'build:e2e-mock'
    ];
    const outDirs = Array.from(command.matchAll(/--outDir (\S+)/g), (match) => match[1]);
    expect(outDirs).toEqual([E2E_MOCK_OUT_DIR, E2E_MOCK_SSR_OUT_DIR]);
    expect(command).toMatch(/node scripts\/prerender\.mjs --e2e-mock$/);
    for (const dir of outDirs) expect(prerenderScript).toContain(`e2eMock ? '${dir}'`);
  });
});

describe('Google이 나오는 운영 빌드의 서버 강제 검사', () => {
  const run = (
    apiOrigin: string | null,
    mode = 'production',
    outDir = 'dist',
    serverEnforced = false,
  ) => findGoogleGateError({ apiOrigin, mode, outDir, serverEnforced, root: '/r' });
  const origin = APPROVED_BETA_API_ORIGIN;

  it('서버 강제를 확인하지 않은 값이면 승인된 주소가 있는 운영 빌드를 막는다', () => {
    expect(run(origin)).toContain('[google-gate]');
    expect(run(origin, 'production', 'dist', true)).toBeNull();
  });

  it('승인된 주소가 없는 빌드는 Google이 나오지 않으므로 통과한다', () => {
    for (const off of [null, '', 'https://other.example.test']) expect(run(off)).toBeNull();
  });

  it('시험용 예외는 정해진 모드와 임시 폴더가 함께 맞을 때만 적용한다', () => {
    expect(run(origin, E2E_MOCK_MODE, E2E_MOCK_OUT_DIR)).toBeNull();
    expect(run(origin, E2E_MOCK_MODE, 'dist')).not.toBeNull();
    expect(run(origin, E2E_MOCK_MODE, `${E2E_MOCK_OUT_DIR}/../../../dist`)).not.toBeNull();
    expect(run(origin, 'production', E2E_MOCK_OUT_DIR)).not.toBeNull();
  });
});

describe('운영자가 채우는 값', () => {
  it('모든 칸이 처리방침이나 이용약관에 실제로 쓰인다', () => {
    const text = JSON.stringify([buildPrivacyPolicy(FILLED), buildTerms(FILLED)]);
    for (const key of KEYS) expect(text).toContain(FILLED[key]);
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

describe('Cloudflare 칸', () => {
  it('값 하나가 칸 전체를 대신한다', () => {
    const keys = [
      'cloudflareContractName',
      'cloudflareCountries',
      'cloudflareRecipient',
      'cloudflareRetention',
      'cloudflareTransferBasis',
    ] as const;
    const values = Object.fromEntries(keys.map((key) => [key, `합성 값 ${key}`]));
    const cells = buildPrivacyPolicy({ ...LEGAL_OWNER_FIELDS, ...values }).sections.flatMap(
      (section) => section.blocks.flatMap((b) => (b.kind === 'table' ? b.rows.flat() : [])),
    );
    for (const key of keys) expect(cells).toContain(`합성 값 ${key}`);
  });

  it('저장소의 실제 값으로 승인된 주소가 있는 운영 빌드가 두 검사를 통과한다', () => {
    const production = { mode: 'production', root: '/r', outDir: 'dist' };
    const apiOrigin = APPROVED_BETA_API_ORIGIN;
    expect(
      findGoogleGateError({
        ...production,
        apiOrigin,
        serverEnforced: GOOGLE_SIGNUP_ENFORCED_BY_SERVER,
      }),
    ).toBeNull();
    expect(
      findLegalGateError({
        ...production,
        apiOrigin,
        fields: LEGAL_OWNER_FIELDS,
        visitStatistics: VISIT_STATISTICS_ENABLED,
        documents: [
          buildPrivacyPolicy(LEGAL_OWNER_FIELDS),
          buildTerms(LEGAL_OWNER_FIELDS),
          SIGNUP_NOTICE_DOCUMENT,
        ],
      }),
    ).toBeNull();
  });

  it('처리방침과 약관에 빈칸과 임시 값이 없다', () => {
    expect(listBlankLegalFields(LEGAL_OWNER_FIELDS)).toEqual([]);
    expect(listDocumentPlaceholders(buildPrivacyPolicy(LEGAL_OWNER_FIELDS))).toEqual([]);
    expect(listDocumentPlaceholders(buildTerms(LEGAL_OWNER_FIELDS))).toEqual([]);
  });
});
