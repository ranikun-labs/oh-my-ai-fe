// 서버가 Google 신규 가입의 만 14세 확인과 약관 동의를 계정 생성 전에 강제하는지 여부(RPL-557, 2026-12-23 Owner 결정).
// false인 동안에는 Google 스위치를 켠 운영 빌드가 실패한다(scripts/legal-fields-gate.ts). 화면만으로는 막을 수 없기 때문이다.
// 서버 강제가 배포되고 실제로 확인된 뒤에만 true로 바꾼다.
export const GOOGLE_SIGNUP_ENFORCED_BY_SERVER: boolean = false;
