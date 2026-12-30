// 문서 허브 메뉴와 주소를 여는지. 빌드가 조건을 계산해 넣는 상수이고 빌드 변수로는 바꿀 수 없다(RPL-633).
// 조건: 승인된 API 주소, 확정된 법률 확인 기록, 빌드 당일(한국 시간)까지 온 시행일(scripts/document-hub-gate.ts의 resolveHubOpen).
export const DOCUMENT_HUB_OPEN: boolean = import.meta.env.DOCUMENT_HUB_OPEN === 'true';
