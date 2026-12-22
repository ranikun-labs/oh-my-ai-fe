// 가입이 열린 운영 빌드에 처리방침·이용약관 빈칸이 남아 있으면 빌드를 멈춘다(RPL-626).
// 가입이 닫힌 빌드는 통과시킨다. 다만 빈칸이 남은 동안에는 닫힌 빌드도 운영에 올리지 않는다(docs/deploy/cloudflare.md 4장).
// 가입이 열렸는지는 화면과 같은 기준(인증 스위치 + 승인 API Origin)으로 판단한다.
import path from 'node:path';
import type { Plugin } from 'vite';

import { DEVAI_AUTH_ENABLED } from '../src/constants/devai-auth-flag';
import {
  LEGAL_OWNER_FIELDS,
  LEGAL_OWNER_FIELD_LABELS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
  type LegalOwnerFields,
} from '../src/constants/legal-owner-fields';
import { parseApprovedApiOrigin } from '../src/lib/beta-api/origin';

// API를 가짜로 바꿔 돌리는 화면 시험용 빌드. 정해진 임시 폴더로 내보낼 때만 검사를 건너뛴다.
// 배포 폴더(dist)로는 이 예외를 쓸 수 없다.
export const E2E_MOCK_MODE = 'e2e-mock';
export const E2E_MOCK_OUT_DIR = 'node_modules/.cache/devai-e2e-mock';

export interface LegalGateInput {
  apiOrigin: string | null;
  mode: string;
  root: string;
  outDir: string;
  fields: LegalOwnerFields;
  visitStatistics: boolean | null;
}

export function findLegalGateError(input: LegalGateInput): string | null {
  const signupOpen = DEVAI_AUTH_ENABLED && parseApprovedApiOrigin(input.apiOrigin) !== null;
  if (!signupOpen) return null;
  const isMockBuild =
    input.mode === E2E_MOCK_MODE &&
    path.resolve(input.root, input.outDir) === path.resolve(input.root, E2E_MOCK_OUT_DIR);
  if (isMockBuild) return null;
  const blanks = listBlankLegalFields(input.fields);
  const names = blanks.map((key) => `- ${key}: ${LEGAL_OWNER_FIELD_LABELS[key]}`);
  if (input.visitStatistics === null)
    names.push('- VISIT_STATISTICS_ENABLED: 방문 통계 사용 여부(true 또는 false)');
  if (names.length === 0) return null;
  return `[legal-fields] 가입이 열린 빌드인데 처리방침·이용약관 빈칸이 ${names.length}개 남아 있습니다. src/constants/legal-owner-fields.ts를 채운 뒤 다시 빌드하세요.\n${names.join('\n')}`;
}

export function legalFieldsGate(): Plugin {
  return {
    name: 'legal-fields-gate',
    apply: 'build',
    configResolved(config) {
      const env: Record<string, unknown> = config.env;
      const origin = env.VITE_BETA_API_ORIGIN;
      const error = findLegalGateError({
        apiOrigin: typeof origin === 'string' ? origin : null,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
        fields: LEGAL_OWNER_FIELDS,
        visitStatistics: VISIT_STATISTICS_ENABLED,
      });
      if (error !== null) throw new Error(error);
    },
  };
}
