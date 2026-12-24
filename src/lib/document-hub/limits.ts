// 문서 하나에 저장할 수 있는 본문 크기(UTF-8 바이트). 서버가 정하는 값이고, 화면은 너무 큰 글을 분석하지 않는 데만 쓴다.
export const DOCUMENT_MAX_BYTES = 102_400;

export const byteLength = (text: string) => new TextEncoder().encode(text).length;
