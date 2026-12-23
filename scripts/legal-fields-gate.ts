// 가입이 열린 운영 빌드에 처리방침·이용약관 빈칸이나 본문의 임시 값([130] 등)이 남아 있으면 빌드를 멈춘다(RPL-626).
// 가입이 닫힌 빌드는 통과시킨다. 다만 빈칸이 남은 동안에는 닫힌 빌드도 운영에 올리지 않는다(docs/deploy/cloudflare.md 4장).
// 가입이 열렸는지는 화면과 같은 기준(인증 스위치 + 승인 API Origin)으로 판단한다.
import path from 'node:path';
import type { Plugin } from 'vite';

import { DEVAI_AUTH_ENABLED } from '../src/constants/devai-auth-flag';
import { GOOGLE_SIGNUP_ENFORCED_BY_SERVER } from '../src/constants/google-server-check';
import { listDocumentPlaceholders, type LegalDocument } from '../src/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  LEGAL_OWNER_FIELD_LABELS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
  type LegalOwnerFields,
} from '../src/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '../src/constants/privacy-policy';
import { buildTerms } from '../src/constants/terms';
import { parseApprovedApiOrigin } from '../src/lib/beta-api/origin';

// API를 가짜로 바꿔 돌리는 화면 시험용 빌드. 정해진 임시 폴더로 내보낼 때만 검사를 건너뛴다.
// 배포 폴더(dist)로는 이 예외를 쓸 수 없다.
export const E2E_MOCK_MODE = 'e2e-mock';
export const E2E_MOCK_OUT_DIR = 'node_modules/.cache/devai-e2e-mock';
// 미리 만든 HTML을 그리는 중간 결과물. prerender.mjs가 쓰고 바로 지운다.
export const E2E_MOCK_SSR_OUT_DIR = 'node_modules/.cache/devai-e2e-mock-ssr';

export interface LegalGateInput {
  apiOrigin: string | null;
  mode: string;
  root: string;
  outDir: string;
  fields: LegalOwnerFields;
  visitStatistics: boolean | null;
  documents: readonly LegalDocument[];
}

function isMockBuild({ mode, root, outDir }: Pick<LegalGateInput, 'mode' | 'root' | 'outDir'>) {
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

export function findLegalGateError(input: LegalGateInput): string | null {
  const signupOpen = DEVAI_AUTH_ENABLED && parseApprovedApiOrigin(input.apiOrigin) !== null;
  if (!signupOpen) return null;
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
      `[legal-placeholders] 가입이 열린 빌드인데 본문에 확정 전 임시 값이 ${placeholders.length}개 남아 있습니다. 법률 검토로 값을 확정한 기록을 남긴 뒤 src/constants/privacy-policy.ts와 terms.ts에서 대괄호를 빼고 다시 빌드하세요.\n${placeholders.join('\n')}`,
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
      const error = findLegalGateError({
        apiOrigin: typeof origin === 'string' ? origin : null,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
        fields: LEGAL_OWNER_FIELDS,
        visitStatistics: VISIT_STATISTICS_ENABLED,
        documents: [buildPrivacyPolicy(LEGAL_OWNER_FIELDS), buildTerms(LEGAL_OWNER_FIELDS)],
      });
      if (error !== null) throw new Error(error);
    },
  };
}
