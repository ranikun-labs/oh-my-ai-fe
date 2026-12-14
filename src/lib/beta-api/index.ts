import { BETA_API_ENDPOINTS, BETA_API_ORIGIN, BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { createBetaApiClient } from '@/lib/beta-api/client';
import { parseApiOrigin, parseMcpServerUrl } from '@/lib/beta-api/origin';

// 단일 연결 지점. 주소와 스위치는 여기서만 읽고, 형식 검증을 거친 값만 넘긴다.
// 지금은 BETA_API_ORIGIN이 null이고 스위치가 OFF라 호출이 생기지 않는다.
// 공개 주소 설정(#6)이 병합되면 아래 origin 인자만 해석된 값으로 바꾼다.
export const betaApi = createBetaApiClient({
  betaApiOrigin: parseApiOrigin(BETA_API_ORIGIN),
  enabled: BETA_PUBLIC_API_ENABLED,
});

// MCP 서버 주소(검증된 값만). 지금은 null이다.
export const MCP_SERVER_URL: string | null = parseMcpServerUrl(BETA_API_ENDPOINTS.mcpServerUrl);

// 수락 뒤 이동할 Identity 가입 주소. 미정이라 null이며, null이면 화면은 '준비 중'을 표시한다.
export const SHARED_IDENTITY_AUTH_URL: string | null = BETA_API_ENDPOINTS.sharedIdentityAuthUrl;
