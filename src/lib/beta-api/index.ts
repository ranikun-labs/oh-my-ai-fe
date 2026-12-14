import { BETA_API_ENDPOINTS, BETA_API_ORIGIN, BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { createBetaApiClient } from '@/lib/beta-api/client';

// 단일 연결 지점. 주소와 스위치는 여기서만 읽는다. 지금은 BETA_API_ORIGIN이 null이고 스위치가 OFF라 호출이 생기지 않는다.
// 공개 주소 설정(#6)이 병합되면 아래 origin 인자만 해석된 값으로 바꾼다.
export const betaApi = createBetaApiClient({
  betaApiOrigin: BETA_API_ORIGIN,
  enabled: BETA_PUBLIC_API_ENABLED,
});

export const SHARED_IDENTITY_AUTH_URL: string | null = BETA_API_ENDPOINTS.sharedIdentityAuthUrl;
