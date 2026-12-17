// consent 흐름의 Bearer 공급 지점 하나. 플래그가 꺼져 있으면 기존 보관소(session.ts)를, 켜져 있으면 Dev AI 인증 클라이언트의 Access를 읽는다.
// 쓰기 쪽(LoginPage의 setAccessToken·clearAccessToken)은 기존 보관소를 그대로 쓴다. 켜짐 경로의 로그인 화면 연결은 후속 변경이다.
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import type { BearerProvider } from '@/lib/beta-api/consent';
import { getAccessToken as getLegacyAccessToken } from '@/lib/beta-api/session';
import { devAiAuth } from '@/lib/devai-auth';

export const defaultBearerProvider: BearerProvider = DEVAI_AUTH_ENABLED
  ? devAiAuth.getAccessToken
  : getLegacyAccessToken;
