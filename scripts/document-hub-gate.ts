// 문서 허브(RPL-633)를 켠 운영 빌드를 멈춘다. 화면 시험용 빌드(pnpm build:e2e-mock)만 통과시킨다. 까닭은 두 가지이고 따로 막는다.
// 1. 실제 연결(VITE_DEVAI_DOCUMENT_HUB_API)이 꺼져 있으면 가짜 자료가 이용자에게 보인다. 공개한 뒤에도 남겨 둔다.
// 2. 아직 공개하지 않았다. 공개를 승인받으면 이 두 번째 검사만 없앤다.
// 처리방침 1.2와 이용약관 1.1은 스위치가 아니라 각각의 기록으로 게시하므로, 기록을 일부만 채운 운영 빌드도 여기서 멈춘다.
import type { Plugin } from 'vite';

import {
  HUB_PRIVACY_OWNER_FIXED,
  HUB_TERMS_OWNER_FIXED,
  hubPrivacyProblems,
  hubTermsProblems,
  PRIVACY_HUB_LEGAL,
  TERMS_HUB_LEGAL,
  type HubLegalRecord,
} from '../src/constants/document-hub-legal';
import { listDocumentPlaceholders, type LegalDocument } from '../src/constants/legal-document';
import { LEGAL_OWNER_FIELDS } from '../src/constants/legal-owner-fields';
import { buildHubPrivacyPolicy } from '../src/constants/privacy-policy-hub';
import { buildHubTerms } from '../src/constants/terms-hub';
import { isMockBuild } from './legal-fields-gate';

// 화면은 상수(HUB_*_OWNER_FIXED)를, 가입 요청은 기록(*_HUB_LEGAL.ownerFixed)을 본다.
// 둘이 다르면 보이지 않은 버전으로 가입을 기록할 수 있어 시험용 빌드도 막는다.
export function findHubFixedMismatch(flag: boolean, fixed: boolean, name: string): string | null {
  if (flag === fixed) return null;
  return `[hub-fixed] ${name}(${flag})와 기록의 ownerFixed(${fixed})가 다릅니다. src/constants/document-hub-legal.ts에서 기록에 상수를 그대로 쓰세요.`;
}

// 처리방침 1.2와 이용약관 1.1은 따로 판정한다. 값을 하나라도 적으면 게시하려는 것으로 본다.
function hubDocumentGateError(
  input: { mode: string; root: string; outDir: string },
  label: string,
  legal: HubLegalRecord,
  problemsOf: (legal: HubLegalRecord) => string[],
  documents: LegalDocument[],
): string | null {
  const requested = legal.ownerFixed || legal.effectiveDate !== null || legal.noticeDate !== null;
  if (!requested || isMockBuild(input)) return null;
  const problems = [
    ...problemsOf(legal).map((name) => `- 기록: ${name}`),
    ...documents.flatMap((document) =>
      listDocumentPlaceholders(document).map(
        (found) => `- 본문의 확정 전 표시(${document.title}): ${found}`,
      ),
    ),
  ];
  if (problems.length === 0) return null;
  return `[${label}] 게시하려는 빌드인데 확정되지 않은 항목이 ${problems.length}개 있습니다. src/constants/document-hub-legal.ts와 해당 본문 파일을 확정한 값으로 채우거나, 아직이면 기록을 비워 두세요. 추측해 채우지 마세요.\n${problems.join('\n')}`;
}

export function findHubPrivacyGateError(
  input: { mode: string; root: string; outDir: string },
  legal: HubLegalRecord = PRIVACY_HUB_LEGAL,
  documents: LegalDocument[] = [buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, legal)],
): string | null {
  return hubDocumentGateError(input, 'privacy-1.2', legal, hubPrivacyProblems, documents);
}

export function findHubTermsGateError(
  input: { mode: string; root: string; outDir: string },
  legal: HubLegalRecord = TERMS_HUB_LEGAL,
  documents: LegalDocument[] = [buildHubTerms(LEGAL_OWNER_FIELDS, legal)],
): string | null {
  return hubDocumentGateError(input, 'terms-1.1', legal, hubTermsProblems, documents);
}

export function findDocumentHubGateError(input: {
  flag: unknown;
  api: unknown;
  mode: string;
  root: string;
  outDir: string;
}): string | null {
  if (input.flag !== 'true' || isMockBuild(input)) return null;
  if (input.api !== 'true')
    return '[document-hub-gate] VITE_DEVAI_DOCUMENT_HUB_API=true가 없으면 문서 허브가 가짜 자료를 보여 줍니다. 이 상태로 VITE_DEVAI_DOCUMENT_HUB_ENABLED=true인 운영 빌드를 만들 수 없습니다. 화면만 볼 때는 개발 서버나 pnpm build:e2e-mock을 쓰세요.';
  return '[document-hub-gate] 문서 허브는 아직 공개 전이라 VITE_DEVAI_DOCUMENT_HUB_ENABLED=true로 운영 빌드를 만들 수 없습니다.';
}

export function documentHubGate(): Plugin {
  return {
    name: 'document-hub-gate',
    apply: 'build',
    configResolved(config) {
      const mismatches = [
        findHubFixedMismatch(
          HUB_PRIVACY_OWNER_FIXED,
          PRIVACY_HUB_LEGAL.ownerFixed,
          'HUB_PRIVACY_OWNER_FIXED',
        ),
        findHubFixedMismatch(
          HUB_TERMS_OWNER_FIXED,
          TERMS_HUB_LEGAL.ownerFixed,
          'HUB_TERMS_OWNER_FIXED',
        ),
      ].filter((m): m is string => m !== null);
      if (mismatches.length > 0) throw new Error(mismatches.join('\n'));
      const privacyError = findHubPrivacyGateError({
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (privacyError !== null) throw new Error(privacyError);
      const termsError = findHubTermsGateError({
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (termsError !== null) throw new Error(termsError);
      const env: Record<string, unknown> = config.env;
      const error = findDocumentHubGateError({
        flag: env.VITE_DEVAI_DOCUMENT_HUB_ENABLED,
        api: env.VITE_DEVAI_DOCUMENT_HUB_API,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (error !== null) throw new Error(error);
    },
  };
}
