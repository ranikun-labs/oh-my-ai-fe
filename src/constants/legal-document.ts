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
