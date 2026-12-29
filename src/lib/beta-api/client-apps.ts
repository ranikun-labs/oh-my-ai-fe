// 공식 클라이언트(앱) 허용 목록. 이 파일만 고친다.
// 동의 진입(/login 쿼리 clientId)과 연결 해제(①②④ clientId)가 모두 여기 목록을 쓴다.
// 화면에 보이는 이름은 constants/official-apps-copy.ts에 있다. 주소는 화면에 보이지 않는다.

// 연결 해제 기본 앱. 앱 고르기(VITE_DEVAI_OFFICIAL_APPS_ENABLED)가 꺼진 화면은 이 앱 하나만 다룬다.
export const DEFAULT_CLIENT_ID = 'devai-claude';
// ChatGPT에 클라이언트 ID를 직접 넣어 연결한 앱. 서버 설정(OAUTH_CHATGPT_CLIENT_ID)이 있을 때만 서버가 받는다.
export const DIRECT_CHATGPT_ID = 'devai-chatgpt';

// 공식 클라이언트 URL 두 개. 글자 하나라도 다르면(대소문자·끝 슬래시·쿼리·fragment) 허용하지 않는다.
export const OFFICIAL_CLIENT_URLS = [
  'https://claude.ai/oauth/mcp-oauth-client-metadata',
  'https://chatgpt.com/oauth/client.json',
] as const;

export const ALLOWED_CLIENT_IDS: readonly string[] = [
  DEFAULT_CLIENT_ID,
  DIRECT_CHATGPT_ID,
  ...OFFICIAL_CLIENT_URLS,
];

// 정확히 일치할 때만 통과한다. 정규화(trim·소문자화·슬래시 제거)는 하지 않는다.
export function isAllowedClientId(value: unknown): value is string {
  return typeof value === 'string' && ALLOWED_CLIENT_IDS.includes(value);
}
