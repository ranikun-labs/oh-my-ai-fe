// 이용약관 버전의 단일 원본. 약관 화면의 표기와 가입 요청의 termsVersion이 같은 값을 쓴다.
// 약관을 바꾸면 이 값과 서버의 약관 목록을 함께 바꾼다. 다르면 서버가 409 TERMS_CHANGED로 가입을 거절한다.
export const TERMS_VERSION = '1.0';
// 웹 글 저장을 더한 약관(terms-hub.ts). 이용약관 1.1 기록(TERMS_HUB_LEGAL)으로 따로 게시한다(RPL-633).
export const TERMS_VERSION_HUB = '1.1';
