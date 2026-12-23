// 서버가 Google 신규 가입의 만 14세 확인과 약관 동의를 계정 생성 전에 강제하는지 여부(RPL-557, 2026-12-23 Owner 결정).
// false면 Google 스위치를 켠 운영 빌드가 실패한다(scripts/legal-fields-gate.ts). 화면만으로는 막을 수 없기 때문이다.
// true면 빌드 검사가 더는 막지 않는다. 그래서 Google 변수는 서버 강제를 실제로 확인한 뒤에만 넣는다(docs/deploy/cloudflare.md 4장).
export const GOOGLE_SIGNUP_ENFORCED_BY_SERVER: boolean = true;
