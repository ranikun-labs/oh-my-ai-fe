// 공식 클라이언트(앱) 허용 목록. 이 파일만 고친다.
// 동의 진입(/login 쿼리 clientId)과 연결 해제(①②④ clientId)가 모두 여기 목록을 쓴다.
// 화면에는 앱 이름(Claude·ChatGPT)만 보이고 주소는 보이지 않는다.

// 연결 해제 기본 앱. 현재 해제 화면은 이 앱 하나만 다룬다(서버 OAUTH_CLIENT_ID = devai-claude).
export const DEFAULT_CLIENT_ID = 'devai-claude';

// 공식 클라이언트 URL 두 개. 글자 하나라도 다르면(대소문자·끝 슬래시·쿼리·fragment) 허용하지 않는다.
export const OFFICIAL_CLIENT_URLS = [
  'https://claude.ai/oauth/mcp-oauth-client-metadata',
  'https://chatgpt.com/oauth/client.json',
] as const;

export const CLIENT_APPS = [
  { clientId: 'devai-claude', label: 'Claude' },
  { clientId: 'devai-chatgpt', label: 'ChatGPT' },
  { clientId: OFFICIAL_CLIENT_URLS[0], label: 'Claude' },
  { clientId: OFFICIAL_CLIENT_URLS[1], label: 'ChatGPT' },
] as const;

export const ALLOWED_CLIENT_IDS: readonly string[] = CLIENT_APPS.map((app) => app.clientId);

// 정확히 일치할 때만 통과한다. 정규화(trim·소문자화·슬래시 제거)는 하지 않는다.
export function isAllowedClientId(value: unknown): value is string {
  return typeof value === 'string' && ALLOWED_CLIENT_IDS.includes(value);
}

// 화면 표시용 앱 이름. 허용 목록에 없으면 null이다.
export function clientAppLabel(clientId: string): string | null {
  return CLIENT_APPS.find((app) => app.clientId === clientId)?.label ?? null;
}
