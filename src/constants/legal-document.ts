// 처리방침·이용약관 화면이 함께 쓰는 문서 구조. 문구는 privacy-policy.ts와 terms.ts에 둔다.
export type LegalBlock =
  | { kind: 'text'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] };

export interface LegalSection {
  title: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  title: string;
  meta: string;
  intro: LegalBlock[];
  sections: LegalSection[];
}

// 확정 전 임시 값 표시: `[130]`, `[40일]`, `[확인: 값]`, `[미정]` 등. 대괄호가 남아 있으면 확정본이 아니다.
const PLACEHOLDER = /\[(?:\d|확인|미정|준비중|tbd|todo)[^\]]*\]?/gi;
const INVISIBLE = /[\s\p{C}\p{Default_Ignorable_Code_Point}]/gu;

export function legalDocumentTexts(doc: LegalDocument): string[] {
  const fromBlocks = (blocks: LegalBlock[]) =>
    blocks.flatMap((block) => {
      if (block.kind === 'text') return [block.text];
      return block.kind === 'list' ? block.items : [...block.head, ...block.rows.flat()];
    });
  return [
    doc.title,
    doc.meta,
    ...fromBlocks(doc.intro),
    ...doc.sections.flatMap((section) => [section.title, ...fromBlocks(section.blocks)]),
  ];
}

// 본문에 남은 임시 값 표시를 찾는다. 전각 괄호·숫자와 보이지 않는 문자를 섞어도 찾는다.
export function listDocumentPlaceholders(doc: LegalDocument): string[] {
  return legalDocumentTexts(doc).flatMap(
    (text) => text.normalize('NFKC').replace(INVISIBLE, '').match(PLACEHOLDER) ?? [],
  );
}
