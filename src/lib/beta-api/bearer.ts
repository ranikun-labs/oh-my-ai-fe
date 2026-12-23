// consent 흐름의 Bearer 공급 지점 하나. 플래그가 꺼져 있으면 기존 보관소(session.ts)를, 켜져 있으면 Dev AI 인증 클라이언트의 Access를 읽는다.
// 쓰기 쪽은 auth-session.ts가 분기한다. 켜짐에서는 LoginPage 로그인과 동의 401 복구가 새 클라이언트를 쓰고, 꺼짐에서는 기존 보관소(session.ts)를 그대로 쓴다.
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import type { BearerProvider } from '@/lib/beta-api/consent';
import { getAccessToken as getLegacyAccessToken } from '@/lib/beta-api/session';
import { devAiAuth } from '@/lib/devai-auth';

export const defaultBearerProvider: BearerProvider = DEVAI_AUTH_ENABLED
  ? devAiAuth.getAccessToken
  : getLegacyAccessToken;
