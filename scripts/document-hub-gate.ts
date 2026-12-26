// 문서 허브(RPL-633)를 켠 운영 빌드를 멈춘다. 화면 시험용 빌드(pnpm build:e2e-mock)만 통과시킨다. 까닭은 두 가지이고 따로 막는다.
// 1. 실제 연결(VITE_DEVAI_DOCUMENT_HUB_API)이 꺼져 있으면 가짜 자료가 이용자에게 보인다. 공개한 뒤에도 남겨 둔다.
// 2. 아직 공개하지 않았다. 공개를 승인받으면 이 두 번째 검사만 없앤다.
import type { Plugin } from 'vite';

import { isMockBuild } from './legal-fields-gate';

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
