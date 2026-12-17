// Dev AI 인증 클라이언트 스위치의 단일 원본. RPL-446.
// false면 클라이언트가 fetch를 한 번도 부르지 않고, 화면은 기존 신청·초대 흐름 그대로다.
// Owner 확인 전 활성화 금지(계약 부록 J 미발효, 경로·SameSite·iss/aud·승인된 FE Origin 미확정).
// 별도 파일인 이유: 파생값(APPLY_INVITE_ENTRY_VISIBLE)을 목 없이 실제로 계산하는 시험에서 이 값만 바꿔 주입하기 위해서다.
export const DEVAI_AUTH_ENABLED = false;
