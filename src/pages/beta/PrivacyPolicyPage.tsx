// 개인정보 처리방침 초안 골격. 정책 본문은 아직 확정되지 않았다.
// 섹션 제목과 '검토 중' 표시만 둔다. 수집 항목·보관 기간·제3자 제공 등 구체 내용은 확정 후 정본 문서를 따라 채운다.
// 이 화면은 정적 출력(prerender)에 넣지 않고 SPA 라우트로만 연다.
const DRAFT_SECTIONS = [
  '수집 항목',
  '이용 목적',
  '보관·삭제',
  '제3자 제공',
  '이용자 권리',
  '문의',
] as const;

const REVIEW_TEXT = '검토 중';

export function PrivacyPolicyPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="privacy-title" className="beta-panel">
        <p className="beta-state" role="status">
          <strong>초안 — 확정 전 정책이 아니에요</strong>이 페이지는 개인정보 처리방침의 골격이에요.
          아래 내용은 검토 중이며 아직 효력이 없어요.
        </p>
        <span className="beta-pill">초안</span>
        <h1 id="privacy-title" className="beta-h2">
          개인정보 처리방침
        </h1>
        {DRAFT_SECTIONS.map((title, index) => (
          <section key={title} aria-labelledby={`privacy-section-${index}`}>
            <h2 id={`privacy-section-${index}`} className="beta-h3">
              {title}
            </h2>
            <p className="beta-note">{REVIEW_TEXT}</p>
          </section>
        ))}
      </section>
    </div>
  );
}
