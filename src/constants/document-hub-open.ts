import { appliedPrivacyVersion, PRIVACY_VERSION_HUB } from './privacy-policy';

// 빌드 조건(RPL-633): 승인된 API 주소와 처리방침 1.2 기록이 게시 조건을 채운 빌드에만 허브 코드가 들어간다.
// 시행 시각은 빌드에서 보지 않는다. 메뉴, 주소, 가이드·연결 화면 문구는 아래 documentHubOpenNow()가 실행 시각으로 정한다.
export const DOCUMENT_HUB_OPEN: boolean = import.meta.env.DOCUMENT_HUB_OPEN === 'true';

// 실행 조건: 지금 시각이 처리방침 1.2 시행 시각 뒤다. 처리방침 적용 버전을 정하는 함수와 같은 판정을 쓴다.
// 서버가 유효 버전을 알려 주게 되면 이 함수 한 곳만 바꾼다.
export function documentHubOpenNow(now: Date = new Date()): boolean {
  return appliedPrivacyVersion(undefined, now) === PRIVACY_VERSION_HUB;
}
