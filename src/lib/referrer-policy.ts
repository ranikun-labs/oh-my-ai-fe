// 화면 단위 Referrer 정책. 프로젝트에 head 관리 라이브러리가 없어서 화면이 마운트될 때만 meta를 넣고,
// 떠날 때 제거한다. 적용 범위는 이 meta가 들어간 뒤 나가는 요청이다(문서 자체의 최초 요청에는 영향이 없다).
export function setReferrerPolicy(policy: 'no-referrer'): () => void {
  const meta = document.createElement('meta');
  meta.name = 'referrer';
  meta.content = policy;
  document.head.appendChild(meta);
  return () => meta.remove();
}
