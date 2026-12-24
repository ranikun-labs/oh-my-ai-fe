// 문서 허브 화면을 여는 스위치. 정확히 'true'일 때만 메뉴와 주소가 생긴다. RPL-633.
// 아직 가짜 데이터만 있어 운영 빌드에서는 켤 수 없다(scripts/document-hub-gate.ts).
export const DOCUMENT_HUB_OPEN: boolean =
  import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true';
