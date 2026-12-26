// 문서 허브 공개의 법률 확인 상태(RPL-633). 법률 확인이 끝나고 시행일을 정하면 이 파일에서만 바꾼다.
// 스위치(VITE_DEVAI_DOCUMENT_HUB_ENABLED)가 켜진 운영 빌드는 reviewed가 true이고 effectiveDate가 있어야 만들 수 있다(scripts/legal-fields-gate.ts).
// 지금은 둘 다 확정 전이다. 추측한 날짜나 확인 완료 표시를 넣지 않는다.
export const DOCUMENT_HUB_LEGAL: { reviewed: boolean; effectiveDate: string | null } = {
  reviewed: false,
  effectiveDate: null,
};
