import { DEVAI_AUTH_ENABLED, DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// 단일 연결 지점. 스위치가 꺼져 있으면 fetch를 부르지 않는다. 값은 빌드 시 주입(env)만 출처로 쓰고 승인 Origin과 정확히 같을 때만 통과한다.
// 아직 어떤 화면도 이 인스턴스를 쓰지 않는다(연결은 계약 발효·Owner 확인 뒤 별도 변경).
export const devAiAuth = createDevAiAuthClient({
  origin: import.meta.env.VITE_BETA_API_ORIGIN ?? null,
  enabled: DEVAI_AUTH_ENABLED,
  paths: DEVAI_AUTH_PATHS,
});
