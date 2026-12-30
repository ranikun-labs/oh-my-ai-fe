// 문서 허브(RPL-633)를 여는 유일한 규칙과 그 빌드 검사. 켜고 끄는 빌드 변수는 없다.
// 열리는 조건: 승인된 API 주소가 있고, 법률 확인 기록이 모두 확정됐고, 시행일이 빌드 당일(한국 시간)이거나 그 전이다.
// 조건이 안 맞으면 빌드는 성공하고 허브만 빠진다. 시행 전에 새 문서를 예고하는 빌드가 여기에 해당한다.
// 처리방침 1.2와 이용약관 1.1은 법률 확인 기록으로 게시하므로, 기록을 일부만 채운 운영 빌드는 여기서 멈춘다.
import path from 'node:path';
import { loadEnv, type Plugin } from 'vite';

import {
  DOCUMENT_HUB_LEGAL,
  HUB_LEGAL_REVIEWED,
  hubLegalProblems,
  hubPrivacyPublished,
  type HubLegalRecord,
} from '../src/constants/document-hub-legal';
import { listDocumentPlaceholders } from '../src/constants/legal-document';
import { LEGAL_OWNER_FIELDS } from '../src/constants/legal-owner-fields';
import { buildHubPrivacyPolicy } from '../src/constants/privacy-policy-hub';
import { buildHubTerms } from '../src/constants/terms-hub';
import { resolveServiceOpen } from '../src/constants/service-open-rule';
import { E2E_MOCK_HUB_MODE, isMockBuild, koreaToday } from './legal-fields-gate';

// 화면은 상수(HUB_LEGAL_REVIEWED)를, 가입 요청은 기록(DOCUMENT_HUB_LEGAL.reviewed)을 본다.
// 둘이 다르면 보이지 않은 버전으로 가입을 기록할 수 있어 시험용 빌드도 막는다.
export function findHubReviewedMismatch(flag: boolean, reviewed: boolean): string | null {
  if (flag === reviewed) return null;
  return `[privacy-1.2] HUB_LEGAL_REVIEWED(${flag})와 DOCUMENT_HUB_LEGAL.reviewed(${reviewed})가 다릅니다. src/constants/document-hub-legal.ts에서 reviewed에 HUB_LEGAL_REVIEWED를 그대로 쓰세요.`;
}

// 확인 완료 표시나 날짜를 하나라도 적으면 게시하려는 것으로 본다. 기간만 하나씩 확정하는 것은 통과한다(새 문서는 아직 나오지 않는다).
export function findHubPrivacyGateError(
  input: { mode: string; root: string; outDir: string },
  legal: HubLegalRecord = DOCUMENT_HUB_LEGAL,
  documents = [
    buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, legal),
    buildHubTerms(LEGAL_OWNER_FIELDS, legal),
  ],
): string | null {
  const requested = legal.reviewed || legal.effectiveDate !== null || legal.noticeDate !== null;
  if (!requested || isMockBuild(input)) return null;
  const problems = [
    ...hubLegalProblems(legal).map((name) => `- 법률 확인 기록: ${name}`),
    ...documents.flatMap((document) =>
      listDocumentPlaceholders(document).map(
        (found) => `- 본문의 확정 전 표시(${document.title}): ${found}`,
      ),
    ),
  ];
  if (problems.length === 0) return null;
  return `[privacy-1.2] 처리방침 1.2와 이용약관 1.1을 게시하려는 빌드인데 확정되지 않은 항목이 ${problems.length}개 있습니다. src/constants/document-hub-legal.ts, privacy-policy-hub.ts, terms-hub.ts를 법률 확인 결과로 채우거나, 아직이면 기록을 비워 두세요. 추측해 채우지 마세요.\n${problems.join('\n')}`;
}

export function resolveHubOpen(
  apiOrigin: string | null,
  today: string = koreaToday(),
  legal: HubLegalRecord = DOCUMENT_HUB_LEGAL,
): boolean {
  return (
    resolveServiceOpen(apiOrigin) &&
    hubPrivacyPublished(legal) &&
    legal.effectiveDate !== null &&
    legal.effectiveDate <= today
  );
}

// 허브 화면을 예시 자료로 미리 보는 모드. 개발 서버와, 정해진 임시 폴더로 내보내는 시험용 빌드에서만 듣는다. 배포 폴더로는 열리지 않는다.
export function hubBuildState(input: {
  command: 'build' | 'serve';
  mode: string;
  root: string;
  outDir: string;
  apiOrigin: string | null;
  today?: string;
  legal?: HubLegalRecord;
}): { open: boolean; sample: boolean } {
  const preview = input.command === 'serve' || isMockBuild(input);
  const open = resolveHubOpen(input.apiOrigin, input.today, input.legal);
  if (preview && input.mode === E2E_MOCK_HUB_MODE) return { open: true, sample: true };
  return { open, sample: input.command === 'build' && preview };
}

const HUB_ENTRY = 'src/pages/document-hub/entry.tsx';
const HUB_SCREENS = 'src/pages/document-hub/';
const HUB_SAMPLE = 'src/lib/document-hub/mock.ts';
const HUB_CANDIDATES = 'src/constants/document-hub-candidates.ts';

// 결과물에 코드가 실제로 들어간 모듈만 고른다. 모듈 목록에는 코드가 전부 빠진 import(닫힌 빌드의 후보 모듈)도 남는다.
export function renderedModuleIds(
  bundle: Record<string, { type: string; modules?: Record<string, { renderedLength: number }> }>,
): string[] {
  return Object.values(bundle).flatMap((file) =>
    file.type === 'chunk' && file.modules
      ? Object.entries(file.modules).flatMap(([id, info]) => (info.renderedLength > 0 ? [id] : []))
      : [],
  );
}

// 결과물에 실제로 들어간 파일이 판정과 맞는지 본다. 맞으면 null. 가이드·연결 문구는 check-hub-off-bundle.mjs가 본다.
// 후보 모듈은 가이드·연결 화면이 DOCUMENT_HUB_OPEN 비교 안에서만 부른다. 닫힌 빌드에서는 그 비교가 접혀 코드가 빠진다.
export function findHubBundleError(
  state: { open: boolean; sample: boolean },
  modules: readonly string[],
): string | null {
  const has = (part: string) => modules.some((id) => id.replaceAll('\\', '/').includes(part));
  if (!state.open && (has(HUB_SCREENS) || has(HUB_CANDIDATES)))
    return '[document-hub-gate] 문서 허브를 여는 조건이 아닌데 허브 화면이나 문구가 결과물에 들어 있습니다.';
  if (state.open && !has(HUB_ENTRY))
    return '[document-hub-gate] 문서 허브를 여는 조건인데 허브 화면이 결과물에 없습니다.';
  if (!state.sample && has(HUB_SAMPLE))
    return '[document-hub-gate] 문서 허브의 예시 자료가 시험용이 아닌 결과물에 들어 있습니다.';
  return null;
}

export function documentHubGate(): Plugin {
  let state = { open: false, sample: false };
  return {
    name: 'document-hub-gate',
    config(config, { command, mode }) {
      // 단위 시험은 값을 직접 바꿔 가며 본다.
      if (mode === 'test') return undefined;
      const root = path.resolve(config.root ?? '.');
      const origin = loadEnv(mode, root).VITE_BETA_API_ORIGIN;
      state = hubBuildState({
        command,
        mode,
        root,
        outDir: config.build?.outDir ?? 'dist',
        apiOrigin: origin ?? null,
      });
      return {
        define: {
          'import.meta.env.DOCUMENT_HUB_OPEN': JSON.stringify(String(state.open)),
          'import.meta.env.DOCUMENT_HUB_SAMPLE': JSON.stringify(String(state.sample)),
        },
      };
    },
    configResolved(config) {
      if (config.command !== 'build') return;
      const mismatch = findHubReviewedMismatch(HUB_LEGAL_REVIEWED, DOCUMENT_HUB_LEGAL.reviewed);
      if (mismatch !== null) throw new Error(mismatch);
      const privacyError = findHubPrivacyGateError({
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (privacyError !== null) throw new Error(privacyError);
      config.logger.info(`문서 허브 판정: ${state.open ? '열림' : '닫힘'}`);
    },
    generateBundle(_options, bundle) {
      const error = findHubBundleError(state, renderedModuleIds(bundle));
      if (error !== null) throw new Error(error);
    },
  };
}
