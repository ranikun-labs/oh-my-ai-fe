/// <reference types="vite/client" />

// 빌드 시 주입하는 Origin 변수(값은 배포 환경에서 주입, 저장소에 값을 쓰지 않는다).
interface ImportMetaEnv {
  readonly VITE_APP_ORIGIN?: string;
  readonly VITE_BETA_API_ORIGIN?: string;
  readonly VITE_OAUTH_ISSUER_ORIGIN?: string;
  readonly VITE_MCP_SERVER_URL?: string;
  readonly VITE_LOGIN_URL?: string;
  readonly VITE_CONSENT_TOKEN_URL?: string;
  readonly VITE_CONSENT_CONFIRM_URL?: string;
  readonly VITE_LOGIN_ENABLED?: string;
  // 아래 둘은 빌드가 조건을 계산해 넣는 상수다(scripts/document-hub-gate.ts). VITE_로 시작하지 않아 환경변수로 넣을 수 없다.
  readonly DOCUMENT_HUB_OPEN?: string;
  readonly DOCUMENT_HUB_SAMPLE?: string;
}
