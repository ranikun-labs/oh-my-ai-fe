// 문서 허브는 아직 실제 API가 없어 가짜 데이터로만 동작한다(RPL-633).
// 가짜 화면이 이용자에게 나가지 않도록, 스위치를 켠 운영 빌드를 멈춘다. 화면 시험용 빌드(pnpm build:e2e-mock)만 통과시킨다.
// 실제 API를 연결하는 작업에서 src/pages/document-hub/entry.tsx의 가짜 구현을 바꾸고 이 검사를 함께 없앤다.
import type { Plugin } from 'vite';

import { isMockBuild } from './legal-fields-gate';

export function findDocumentHubGateError(input: {
  flag: unknown;
  mode: string;
  root: string;
  outDir: string;
}): string | null {
  if (input.flag !== 'true' || isMockBuild(input)) return null;
  return '[document-hub-gate] 문서 허브는 아직 가짜 데이터로만 동작해서 VITE_DEVAI_DOCUMENT_HUB_ENABLED=true로 운영 빌드를 만들 수 없습니다. 화면만 볼 때는 개발 서버나 pnpm build:e2e-mock을 쓰세요.';
}

export function documentHubGate(): Plugin {
  return {
    name: 'document-hub-gate',
    apply: 'build',
    configResolved(config) {
      const env: Record<string, unknown> = config.env;
      const error = findDocumentHubGateError({
        flag: env.VITE_DEVAI_DOCUMENT_HUB_ENABLED,
        mode: config.mode,
        root: config.root,
        outDir: config.build.outDir,
      });
      if (error !== null) throw new Error(error);
    },
  };
}
