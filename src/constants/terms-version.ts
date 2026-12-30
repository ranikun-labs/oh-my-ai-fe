// 이용약관 버전의 단일 원본. 약관 화면의 표기와 가입 요청의 termsVersion이 같은 값을 쓴다.
// 약관을 바꾸면 이 값과 서버의 약관 목록을 함께 바꾼다. 다르면 서버가 409 TERMS_CHANGED로 가입을 거절한다.
import {
  hubEffectiveAt,
  hubTermsPublished,
  TERMS_HUB_LEGAL,
  type HubLegalRecord,
} from './document-hub-legal';

export const TERMS_VERSION = '1.0';
// 웹 글 저장을 더한 약관(terms-hub.ts). 이용약관 1.1 기록(TERMS_HUB_LEGAL)으로 따로 게시한다(RPL-633).
export const TERMS_VERSION_HUB = '1.1';

// 지금 적용 중인 약관 버전. 이용약관 1.1 기록이 게시 조건을 채우고 시행일 한국 시간 0시가 지나야 1.1이다.
// 처리방침 1.2의 시행일과는 따로 정한다. 예고 기간에는 1.0이다. 서버도 약관 목록의 시행일 0시에 스스로 바뀐다.
export function appliedTermsVersion(
  now: Date = new Date(),
  hub: HubLegalRecord = TERMS_HUB_LEGAL,
): string {
  return hubTermsPublished(hub) && (hubEffectiveAt(hub) ?? Infinity) <= now.getTime()
    ? TERMS_VERSION_HUB
    : TERMS_VERSION;
}
