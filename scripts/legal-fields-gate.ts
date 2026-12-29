// 가입이 열린 운영 빌드에 처리방침·이용약관 빈칸이나 본문의 임시 값([130] 등)이 남아 있으면 빌드를 멈춘다(RPL-626).
// 가입이 닫힌 빌드는 통과시킨다. 초안 표시 상태로 운영에 올릴지는 Owner가 승격 때 승인한다(docs/deploy/cloudflare.md 4장).
// 가입이 열렸는지는 화면과 같은 규칙(src/constants/signup-open-rule.ts)으로 판단한다.
import path from 'node:path';
import type { Plugin } from 'vite';

import { GOOGLE_SIGNUP_ENFORCED_BY_SERVER } from '../src/constants/google-server-check';
import { listDocumentPlaceholders, type LegalDocument } from '../src/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  LEGAL_OWNER_FIELD_LABELS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
  type LegalOwnerFields,
} from '../src/constants/legal-owner-fields';
import { buildPrivacyPolicy, emailPrivacyPublished } from '../src/constants/privacy-policy';
import { GOOGLE_SIGNUP_NOTICE_ITEMS, SIGNUP_NOTICE } from '../src/constants/signup-notice';
import {
  isSignupRequested,
  needsLegalNotice,
  resolveSignupOpen,
} from '../src/constants/signup-open-rule';
import { buildTerms } from '../src/constants/terms';
import { EMAIL_ONLY_SIGNUP_NOTICE_ITEMS } from '../src/constants/signup-notice';
import { EMAIL_PRIVACY_EFFECTIVE_DATE } from '../src/constants/legal-owner-fields';
import { buildHubPrivacyPolicy, buildHubTerms } from '../src/constants/document-hub-candidates';
import { DOCUMENT_HUB_LEGAL } from '../src/constants/document-hub-legal';
import { TERMS_VERSION } from '../src/constants/terms-version';
import { failureMessages, legalApprovalProblem, LEGAL_HASH_VAR } from './deploy-build.mjs';
import { legalHash, readLegalFiles } from './legal-hash.mjs';

// API를 가짜로 바꿔 돌리는 화면 시험용 빌드. 정해진 임시 폴더로 내보낼 때만 검사를 건너뛴다.
// 배포 폴더(dist)로는 이 예외를 쓸 수 없다.
export const E2E_MOCK_MODE = 'e2e-mock';
export const E2E_MOCK_OUT_DIR = 'node_modules/.cache/devai-e2e-mock';
// 미리 만든 HTML을 그리는 중간 결과물. prerender.mjs가 쓰고 바로 지운다.
export const E2E_MOCK_SSR_OUT_DIR = 'node_modules/.cache/devai-e2e-mock-ssr';

// 가입 화면의 안내도 처리방침과 같은 기간을 쓰므로 함께 검사한다. Google로 가입할 때의 안내도 넣는다.
export const SIGNUP_NOTICE_DOCUMENT: LegalDocument = {
  title: '가입 전 안내',
  meta: '',
  intro: [
    {
      kind: 'list',
      items: [...SIGNUP_NOTICE.items, ...GOOGLE_SIGNUP_NOTICE_ITEMS].map((item) => item.text),
    },
  ],
  sections: [],
};

// 이메일로만 가입하는 화면(RPL-673)을 켠 운영 빌드. 스위치가 정확히 'true'면 켠 것으로 본다.
// 문안이 바뀌면 법률 문구 지문도 바뀌므로 승인 값(DEVAI_LEGAL_APPROVED_SHA256)이 현재 지문과 같아야 한다.
// 판정은 deploy:build와 같은 함수(legalApprovalProblem)를 쓴다. 꺼진 빌드는 지금처럼 통과한다.
export const EMAIL_SIGNUP_FLAG = 'VITE_DEVAI_EMAIL_SIGNUP_ENABLED';

export const EMAIL_SIGNUP_NOTICE_DOCUMENT: LegalDocument = {
  title: '가입 전 안내',
  meta: '',
  intro: [{ kind: 'list', items: EMAIL_ONLY_SIGNUP_NOTICE_ITEMS.map((item) => item.text) }],
  sections: [],
};

export function currentLegalHash(root: string): string | null {
  try {
    return legalHash(readLegalFiles(root));
  } catch {
    return null;
  }
}

export interface EmailSignupGateInput extends Pick<LegalGateInput, 'mode' | 'root' | 'outDir'> {
  emailFlag: unknown;
  // 이메일 가입 화면은 가입이 열린 빌드(EMAIL_SIGNUP_OPEN과 같은 규칙)에서만 나온다. 스위치만 켜면 모순이므로 막는다.
  signupFlag: unknown;
  apiOrigin: string | null;
  approvedHash: unknown;
  currentHash: string | null;
  items?: readonly { label: string; text: string }[];
  // 이메일 가입 처리방침(1.1)의 시행일. 생략하면 legal-owner-fields의 값을 쓴다.
  privacyDate?: string | null;
  // 한국 시간 오늘(YYYY-MM-DD). 생략하면 지금 날짜를 쓴다. 시험은 고정 값을 넣는다.
  today?: string;
}

// 한국 시간 기준 오늘 날짜(YYYY-MM-DD).
export function koreaToday(now: number = Date.now()): string {
  return new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function findEmailSignupGateError(input: EmailSignupGateInput): string | null {
  if (input.emailFlag !== 'true' || isMockBuild(input)) return null;
  const errors: string[] = [];
  if (!resolveSignupOpen(input.signupFlag, input.apiOrigin))
    errors.push(
      '[email-signup-gate] 이메일 가입 스위치(VITE_DEVAI_EMAIL_SIGNUP_ENABLED=true)를 켰지만 가입이 열리지 않았습니다. 화면은 가입이 열린 빌드에서만 나오므로 VITE_DEVAI_SIGNUP_OPEN=true와 승인된 VITE_BETA_API_ORIGIN을 함께 넣거나 스위치를 빼세요.',
    );
  const kind = legalApprovalProblem({ [LEGAL_HASH_VAR]: input.approvedHash }, input.currentHash);
  if (kind !== null) errors.push(...failureMessages({ ok: false, stage: 'legal', kind }));
  const receive = (input.items ?? EMAIL_ONLY_SIGNUP_NOTICE_ITEMS).find(
    (item) => item.label === '받는 정보:',
  );
  if (receive === undefined || receive.text.includes('아이디'))
    errors.push(
      `[email-signup-notice] 이메일로만 가입하는 화면을 켰는데 가입 전 안내의 "받는 정보"가 아이디를 받는다고 적혀 있거나 없습니다. 이메일 가입은 아이디를 받지 않으므로 src/constants/signup-notice.ts의 EMAIL_ONLY_SIGNUP_NOTICE_ITEMS를 고치세요.`,
    );
  const privacyDate =
    input.privacyDate === undefined ? EMAIL_PRIVACY_EFFECTIVE_DATE : input.privacyDate;
  if (!emailPrivacyPublished(privacyDate))
    errors.push(
      '[email-privacy-date] 이메일 가입 처리방침(버전 1.1)의 시행일이 비어 있거나 달력 날짜(YYYY-MM-DD)가 아닙니다. src/constants/legal-owner-fields.ts의 EMAIL_PRIVACY_EFFECTIVE_DATE를 Owner와 법률 확인으로 정한 날짜로 채우세요. 날짜를 추측해 넣지 마세요.',
    );
  else if (privacyDate !== null && privacyDate > (input.today ?? koreaToday()))
    errors.push(
      `[email-privacy-date] 이메일 가입을 켠 빌드인데 처리방침 시행일(${privacyDate})이 오늘(한국 시간)보다 뒤입니다. 시행일이 지난 뒤에 켜세요.`,
    );
  return errors.length === 0 ? null : errors.join('\n');
}

// 처리방침 1.1 시행일의 형식 검사. 빈칸은 통과시키고(1.0이 나온다), 적었는데 달력 날짜가 아니면 스위치와 무관하게 막는다.
export function findEmailPrivacyDateError(
  date: string | null = EMAIL_PRIVACY_EFFECTIVE_DATE,
): string | null {
  if (date === null || emailPrivacyPublished(date)) return null;
  return '[email-privacy-date] 처리방침 1.1 시행일이 달력 날짜(YYYY-MM-DD)가 아닙니다. src/constants/legal-owner-fields.ts의 EMAIL_PRIVACY_EFFECTIVE_DATE를 고치세요.';
}

export interface LegalGateInput {
  signupFlag: unknown;
  googleFlag: unknown;
  apiOrigin: string | null;
  mode: string;
  root: string;
  outDir: string;
  fields: LegalOwnerFields;
  visitStatistics: boolean | null;
  documents: readonly LegalDocument[];
}

export function isMockBuild({
  mode,
  root,
  outDir,
}: Pick<LegalGateInput, 'mode' | 'root' | 'outDir'>) {
  return (
    mode === E2E_MOCK_MODE &&
    [E2E_MOCK_OUT_DIR, E2E_MOCK_SSR_OUT_DIR].some(
      (allowed) => path.resolve(root, outDir) === path.resolve(root, allowed),
    )
  );
}

export interface GoogleGateInput extends Pick<LegalGateInput, 'mode' | 'root' | 'outDir'> {
  googleFlag: unknown;
  serverEnforced: boolean;
}

// Google 신규 가입의 연령·약관 확인을 서버가 강제하기 전에는 Google을 켠 운영 빌드를 막는다(RPL-557).
export function findGoogleGateError(input: GoogleGateInput): string | null {
  if (input.googleFlag !== 'true' || input.serverEnforced || isMockBuild(input)) return null;
  return '[google-gate] 서버가 Google 신규 가입의 만 14세 확인과 약관 동의를 아직 강제하지 않아 VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true로 운영 빌드를 만들 수 없습니다. 서버 강제를 확인한 뒤 src/constants/google-server-check.ts를 바꾸세요.';
}

// 서로 맞지 않는 스위치 조합을 막는다. 시험용 빌드에도 예외가 없다.
export function findSwitchGateError(input: {
  signupFlag: unknown;
  googleFlag: unknown;
  googleButtonFlag: unknown;
  disconnectFlag: unknown;
  apiOrigin: string | null;
}): string | null {
  const open = resolveSignupOpen(input.signupFlag, input.apiOrigin);
  if (isSignupRequested(input.signupFlag) && !open)
    return '[signup-gate] VITE_DEVAI_SIGNUP_OPEN=true인데 승인된 VITE_BETA_API_ORIGIN이 없어 가입을 받을 수 없습니다. API 주소를 넣거나 가입 스위치를 빼세요.';
  if (input.googleButtonFlag === 'true' && input.googleFlag !== 'true')
    return '[google-gate] Google 화면이 꺼져 있어 버튼을 눌러도 로그인을 마칠 수 없습니다. VITE_DEVAI_GOOGLE_BUTTON_ENABLED=true를 쓰려면 VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true도 넣으세요.';
  if (input.googleFlag === 'true' && !open)
    return '[signup-gate] Google 로그인은 새 가입으로 이어질 수 있어, 가입이 닫힌 빌드에서는 VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true를 쓸 수 없습니다.';
  if (input.googleFlag === 'true' && input.disconnectFlag !== 'true')
    return '[google-gate] Google로 가입한 사람이 스스로 연결을 끊을 화면이 없습니다. VITE_DEVAI_GOOGLE_LOGIN_ENABLED=true를 쓰려면 VITE_DEVAI_DISCONNECT_ENABLED=true도 넣으세요.';
  return null;
}

// 문서 허브(RPL-633) 스위치를 켠 빌드는 법률 확인과 시행일이 정해져야 만든다. 시험용 빌드는 통과시킨다.
export interface HubLegalGateInput extends Pick<LegalGateInput, 'mode' | 'root' | 'outDir'> {
  hubFlag: unknown;
  reviewed: boolean;
  effectiveDate: string | null;
}

export function findHubLegalGateError(input: HubLegalGateInput): string | null {
  if (input.hubFlag !== 'true' || isMockBuild(input)) return null;
  const date = input.effectiveDate;
  const validDate =
    date !== null &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(`${date}T00:00:00Z`));
  if (input.reviewed === true && validDate) return null;
  return `[hub-legal] 문서 허브 스위치(VITE_DEVAI_DOCUMENT_HUB_ENABLED=true)를 켰지만 법률 확인과 시행일이 확정되지 않았습니다(법률 확인 ${input.reviewed === true ? '완료' : '미확정'}, 시행일 ${date ?? '없음'}). src/constants/document-hub-legal.ts에서 확인 기록과 YYYY-MM-DD 시행일을 채운 뒤 다시 빌드하세요.`;
}

// 문서 허브 후보 문구(RPL-633)는 법률 확인 상태와 상관없이 공개 전 검사를 통과해야 한다.
// 확정 전 표시([확인 중])가 남았거나 약관 버전이 아직 1.0이면 켠 운영 빌드를 막는다. 시험용 빌드는 통과시킨다.
export interface HubCopyGateInput extends Pick<LegalGateInput, 'mode' | 'root' | 'outDir'> {
  hubFlag: unknown;
  termsVersion: string;
  documents: readonly LegalDocument[];
}

export function findHubCopyGateError(input: HubCopyGateInput): string | null {
  if (input.hubFlag !== 'true' || isMockBuild(input)) return null;
  const errors: string[] = [];
  if (input.termsVersion === '1.0')
    errors.push(
      '[hub-terms] 문서 허브 후보 약관이 아직 버전 1.0입니다. 공개 전에 src/constants/terms-version.ts와 서버 약관 목록을 함께 올리세요.',
    );
  const placeholders = input.documents.flatMap((doc) =>
    listDocumentPlaceholders(doc).map((found) => `- ${doc.title}: ${found}`),
  );
  if (placeholders.length > 0)
    errors.push(
      `[hub-placeholders] 문서 허브 후보 문구에 확정 전 표시가 ${placeholders.length}개 남아 있습니다. 법률 확인으로 문구를 확정한 뒤 다시 빌드하세요.\n${placeholders.join('\n')}`,
    );
  return errors.length === 0 ? null : errors.join('\n');
}

export function findLegalGateError(input: LegalGateInput): string | null {
  if (!needsLegalNotice(input)) return null;
  if (isMockBuild(input)) return null;
  const blanks = listBlankLegalFields(input.fields);
  const names = blanks.map((key) => `- ${key}: ${LEGAL_OWNER_FIELD_LABELS[key]}`);
  if (input.visitStatistics === null)
    names.push('- VISIT_STATISTICS_ENABLED: 방문 통계 사용 여부(true 또는 false)');
  const errors: string[] = [];
  if (names.length > 0)
    errors.push(
      `[legal-fields] 가입이 열린 빌드인데 처리방침·이용약관 빈칸이 ${names.length}개 남아 있습니다. src/constants/legal-owner-fields.ts를 채운 뒤 다시 빌드하세요.\n${names.join('\n')}`,
    );
  const placeholders = input.documents.flatMap((doc) =>
    listDocumentPlaceholders(doc).map((found) => `- ${doc.title}: ${found}`),
  );
  if (placeholders.length > 0)
    errors.push(
      `[legal-placeholders] 가입이 열린 빌드인데 본문에 확정 전 임시 값이 ${placeholders.length}개 남아 있습니다. 법률 검토로 값을 확정한 기록을 남긴 뒤 src/constants의 privacy-policy.ts, terms.ts, legal-periods.ts에서 대괄호를 빼고 다시 빌드하세요.\n${placeholders.join('\n')}`,
    );
  return errors.length === 0 ? null : errors.join('\n');
}

export function legalFieldsGate(): Plugin {
  return {
    name: 'legal-fields-gate',
    apply: 'build',
    configResolved(config) {
      const env: Record<string, unknown> = config.env;
      const googleError = findGoogleGateError({
        googleFlag: env.VITE_DEVAI_GOOGLE_LOGIN_ENABLED,
        serverEnforced: GOOGLE_SIGNUP_ENFORCED_BY_SERVER,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (googleError !== null) throw new Error(googleError);
      const origin = env.VITE_BETA_API_ORIGIN;
      const apiOrigin = typeof origin === 'string' ? origin : null;
      const signupFlag = env.VITE_DEVAI_SIGNUP_OPEN;
      const switchError = findSwitchGateError({
        signupFlag,
        googleFlag: env.VITE_DEVAI_GOOGLE_LOGIN_ENABLED,
        googleButtonFlag: env.VITE_DEVAI_GOOGLE_BUTTON_ENABLED,
        disconnectFlag: env.VITE_DEVAI_DISCONNECT_ENABLED,
        apiOrigin,
      });
      if (switchError !== null) throw new Error(switchError);
      const hubLegalError = findHubLegalGateError({
        hubFlag: env.VITE_DEVAI_DOCUMENT_HUB_ENABLED,
        reviewed: DOCUMENT_HUB_LEGAL.reviewed,
        effectiveDate: DOCUMENT_HUB_LEGAL.effectiveDate,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (hubLegalError !== null) throw new Error(hubLegalError);
      const hubCopyError = findHubCopyGateError({
        hubFlag: env.VITE_DEVAI_DOCUMENT_HUB_ENABLED,
        termsVersion: TERMS_VERSION,
        documents: [buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS), buildHubTerms(LEGAL_OWNER_FIELDS)],
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (hubCopyError !== null) throw new Error(hubCopyError);
      const emailFlag = env[EMAIL_SIGNUP_FLAG];
      const privacyDateError = findEmailPrivacyDateError(EMAIL_PRIVACY_EFFECTIVE_DATE);
      if (privacyDateError !== null) throw new Error(privacyDateError);
      const emailError = findEmailSignupGateError({
        emailFlag,
        signupFlag: env.VITE_DEVAI_SIGNUP_OPEN,
        apiOrigin,
        approvedHash: process.env[LEGAL_HASH_VAR],
        currentHash: currentLegalHash(config.root),
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (emailError !== null) throw new Error(emailError);
      const error = findLegalGateError({
        signupFlag,
        googleFlag: env.VITE_DEVAI_GOOGLE_LOGIN_ENABLED,
        apiOrigin,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
        fields: LEGAL_OWNER_FIELDS,
        visitStatistics: VISIT_STATISTICS_ENABLED,
        documents: [
          buildPrivacyPolicy(LEGAL_OWNER_FIELDS),
          buildTerms(LEGAL_OWNER_FIELDS),
          SIGNUP_NOTICE_DOCUMENT,
          ...(emailFlag === 'true' || emailPrivacyPublished()
            ? [
                buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true }),
                EMAIL_SIGNUP_NOTICE_DOCUMENT,
              ]
            : []),
        ],
      });
      if (error !== null) throw new Error(error);
    },
  };
}
