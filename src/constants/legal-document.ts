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

// 화면에 보일 때만 잠정 기간을 읽기 쉽게 바꾼다(`[130]일` -> `130일(예정)`). 원문의 대괄호는 남겨 빌드 검사가 계속 막게 한다.
export function legalDisplayText(text: string): string {
  return text.replace(/\[(\d+)\]일/g, '$1일(예정)');
}

// 확정 전 임시 값은 대괄호로 표시한다(`[130]`, `[확인: 값]`). 본문에는 다른 용도로 대괄호를 쓰지 않으므로 하나라도 있으면 확정본이 아니다.
const PLACEHOLDER = /[[【〔][^\]】〕]*[\]】〕]?|[\]】〕]/g;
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
