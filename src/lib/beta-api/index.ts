import { BETA_ORIGINS, BETA_API_ENDPOINTS, BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { createBetaApiClient } from '@/lib/beta-api/client';

// 단일 연결 지점. 주소는 빌드 시 주입(env)만 출처로 쓰고, constants의 검증기를 거친 값만 넘긴다(M-02, m-01).
// 승인 Origin과 정확히 다르거나 스위치가 OFF면 null이라 호출이 생기지 않는다.
export const betaApi = createBetaApiClient({
  betaApiOrigin: BETA_ORIGINS.betaApiOrigin,
  enabled: BETA_PUBLIC_API_ENABLED,
});

// MCP 서버 주소(검증된 값만). 화면 표시도 이 값 하나만 쓴다(m-01).
export const MCP_SERVER_URL: string | null = BETA_ORIGINS.mcpServerUrl;

// 수락 뒤 이동할 Identity 가입 주소. 미정이라 null이며, null이면 화면은 '준비 중'을 표시한다.
export const SHARED_IDENTITY_AUTH_URL: string | null = BETA_API_ENDPOINTS.sharedIdentityAuthUrl;
