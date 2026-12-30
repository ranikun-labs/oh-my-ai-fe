// 문서 허브 빌드 조건(RPL-633). 승인된 API 주소와 처리방침 1.2 기록이 게시 조건을 채운 빌드에서만 'true'다.
// 예약 공개는 하지 않는다(Owner 상시 규칙). 배포되면 바로 열린다. 법률 문서 버전만 서버 응답을 따른다.
export const DOCUMENT_HUB_OPEN: boolean = import.meta.env.DOCUMENT_HUB_OPEN === 'true';
