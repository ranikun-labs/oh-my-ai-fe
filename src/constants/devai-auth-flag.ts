// Dev AI 인증 클라이언트 스위치의 단일 원본. RPL-446.
// true면 로그인·동의 흐름이 Dev AI 인증 클라이언트를 쓴다. 승인 Origin(VITE_BETA_API_ORIGIN)이 맞지 않으면 클라이언트가 호출 불가(null)로 꺼져 fetch를 부르지 않는다.
// 2026-12-18 Owner 활성화 승인(RPL-446). 신청·초대 라우트는 스위치와 무관하게 유지된다.
// 별도 파일인 이유: 스위치만 목으로 바꿔 꺼짐·켜짐 경로를 함께 시험하기 위해서다.
export const DEVAI_AUTH_ENABLED = true;
