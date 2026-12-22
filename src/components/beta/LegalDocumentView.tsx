import '@/styles/legal.css';
import type { LegalBlock, LegalDocument } from '@/constants/legal-document';

// 처리방침·이용약관 공통 화면. 표는 좁은 화면에서 표 안에서만 가로로 움직인다(키보드로도 움직일 수 있게 초점을 받는다).
function Block({ block, label }: { block: LegalBlock; label: string }) {
  if (block.kind === 'text') return <p>{block.text}</p>;
  if (block.kind === 'list') {
    return (
      <ul className="beta-list">
        {block.items.map((item) => (
          <li key={item}>{item}</li>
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
                    {cell}
                  </th>
                ) : (
                  <td key={index}>{cell}</td>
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

export function LegalDocumentView({ id, document: doc, draft }: LegalDocumentViewProps) {
  return (
    <div className="beta-section">
      <article aria-labelledby={`${id}-title`} className="beta-panel legal-document">
        {draft ? (
          <p className="beta-state" role="status">
            <strong>초안 — 확정 전 정책이 아니에요</strong>
          </p>
        ) : null}
        <h1 id={`${id}-title`} className="beta-h2">
          {doc.title}
        </h1>
        <p className="beta-note">{doc.meta}</p>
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
      </article>
    </div>
  );
}
