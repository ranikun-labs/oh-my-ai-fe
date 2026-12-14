// 무료 Beta API 경로·도메인의 단일 원본. 값이 정해지기 전까지 모두 null(미정)이다.
// 주소·경로가 생기면 이 파일의 값만 바꾼다. 화면 컴포넌트에는 주소나 경로를 쓰지 않는다.

// Beta 공개 API(신청·초대·연결)가 열렸는지 여부. 지금은 Draft 상태라 꺼져 있다.
export const BETA_PUBLIC_API_ENABLED = false;

export interface BetaApiEndpoints {
  baseUrl: string | null;
  applyPath: string | null;
  inviteCheckPath: string | null;
  inviteAcceptPath: string | null;
  sharedIdentityAuthUrl: string | null;
  mcpServerUrl: string | null;
  oauthConsentPath: string | null;
  oauthDisconnectPath: string | null;
}

export const BETA_API_ENDPOINTS: BetaApiEndpoints = {
  baseUrl: null,
  applyPath: null,
  inviteCheckPath: null,
  inviteAcceptPath: null,
  sharedIdentityAuthUrl: null,
  mcpServerUrl: null,
  oauthConsentPath: null,
  oauthDisconnectPath: null,
};

// 초대 토큰 전송 방식(FE 계약 v1). 토큰은 URL 경로나 쿼리에 넣지 않고 요청 본문으로만 보낸다.
// 이유: URL은 서버 접근 로그·브라우저 기록·Referer에 남을 수 있다.
export const INVITE_TOKEN_TRANSPORT = 'body' as const;

// 승인된 API Origin(고정). 값이 정해지기 전까지 null이라 요청 빌더는 아무 요청도 만들지 않는다.
// 허용 목적지는 이 Origin과 위 inviteCheckPath·inviteAcceptPath 두 경로뿐이다.
export const BETA_API_ORIGIN: string | null = null;
