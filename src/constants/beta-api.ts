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
