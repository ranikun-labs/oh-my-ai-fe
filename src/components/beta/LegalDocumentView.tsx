import '@/styles/legal.css';
import { legalDisplayText, type LegalBlock, type LegalDocument } from '@/constants/legal-document';

// 처리방침·이용약관 공통 화면. 표는 좁은 화면에서 표 안에서만 가로로 움직인다(키보드로도 움직일 수 있게 초점을 받는다).
function Block({ block, label }: { block: LegalBlock; label: string }) {
  if (block.kind === 'text') return <p>{legalDisplayText(block.text)}</p>;
  if (block.kind === 'list') {
    return (
      <ul className="beta-list">
        {block.items.map((item) => (
          <li key={item}>{legalDisplayText(item)}</li>
        ))}
      </ul>
    );
  }
  return (
    <div className="legal-table" role="region" aria-label={`${label} 표`} tabIndex={0}>
      <table className="beta-table">
        <thead>
          <tr>
            {block.head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row">
                    {legalDisplayText(cell)}
                  </th>
                ) : (
                  <td key={index}>{legalDisplayText(cell)}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface LegalDocumentViewProps {
  id: string;
  document: LegalDocument;
  // 채우지 않은 칸이 있으면 확정본이 아니라고 알린다.
  draft: boolean;
}

// 머리말 뒤의 본문(도입 문단과 절). 화면 밖에서 이전 버전을 접어 보여 줄 때도 같은 마크업을 쓴다.
export function LegalDocumentBody({ id, document: doc }: { id: string; document: LegalDocument }) {
  return (
    <>
      {doc.intro.map((block, index) => (
        <Block key={index} block={block} label={doc.title} />
      ))}
      {doc.sections.map((section, index) => (
        <section
          key={section.title}
          aria-labelledby={`${id}-section-${index}`}
          className="legal-section"
        >
          <h2 id={`${id}-section-${index}`} className="beta-h3">
            {section.title}
          </h2>
          {section.blocks.map((block, blockIndex) => (
            <Block key={blockIndex} block={block} label={section.title} />
          ))}
        </section>
      ))}
    </>
  );
}

export function LegalDocumentView({ id, document: doc, draft }: LegalDocumentViewProps) {
  return (
    <div className="beta-section">
      <article aria-labelledby={`${id}-title`} className="beta-panel legal-document">
        {draft ? (
          <div className="beta-state" role="status">
            <strong>초안이에요. 아직 확정된 정책이 아니에요.</strong>
            <span>‘확인 중’은 정해지지 않은 내용이고, ‘(예정)’이 붙은 기간은 바뀔 수 있어요.</span>
          </div>
        ) : null}
        <h1 id={`${id}-title`} className="beta-h2">
          {doc.title}
        </h1>
        <p className="beta-note">
          {doc.meta}
          {draft ? '(초안)' : ''}
        </p>
        <LegalDocumentBody id={id} document={doc} />
      </article>
    </div>
  );
}

// 지금 문서 아래에 두는 다른 버전의 전체 내용. 요약은 버튼처럼 키보드로 열 수 있다(RPL-673). 예고는 펼쳐 둔다(RPL-633).
export function OtherVersion({
  id,
  version,
  doc,
  summary = `버전 ${version} 전체 내용 보기`,
  open = false,
}: {
  id: string;
  version: string;
  doc: LegalDocument;
  summary?: string;
  open?: boolean;
}) {
  return (
    <div className="beta-section">
      <details className="beta-panel legal-previous" open={open}>
        <summary>{summary}</summary>
        <article aria-label={`${doc.title} 버전 ${version} 전체 내용`} className="legal-document">
          <p className="beta-note">{doc.meta}</p>
          <LegalDocumentBody id={id} document={doc} />
        </article>
      </details>
    </div>
  );
}
