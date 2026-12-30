// 문서 허브 메뉴와 주소를 여는지. 빌드가 조건을 계산해 넣는 상수이고 빌드 변수로는 바꿀 수 없다(RPL-633).
// 조건: 승인된 API 주소와 게시된 처리방침 1.2 기록(scripts/document-hub-gate.ts의 resolveHubOpen).
// 열린 빌드는 배포되는 즉시 열린다. 시행 시각을 실행 시점에 따로 보지 않는다.
export const DOCUMENT_HUB_OPEN: boolean = import.meta.env.DOCUMENT_HUB_OPEN === 'true';
