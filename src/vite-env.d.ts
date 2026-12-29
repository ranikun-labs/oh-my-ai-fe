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
  readonly VITE_DEVAI_GOOGLE_LOGIN_ENABLED?: string;
  readonly VITE_DEVAI_GOOGLE_BUTTON_ENABLED?: string;
  readonly VITE_DEVAI_SIGNUP_OPEN?: string;
  readonly VITE_DEVAI_DISCONNECT_ENABLED?: string;
  readonly VITE_DEVAI_OFFICIAL_APPS_ENABLED?: string;
  readonly VITE_DEVAI_PASSWORD_RESET_ENABLED?: string;
  readonly VITE_DEVAI_DOCUMENT_HUB_ENABLED?: string;
  readonly VITE_DEVAI_DOCUMENT_HUB_API?: string;
}
