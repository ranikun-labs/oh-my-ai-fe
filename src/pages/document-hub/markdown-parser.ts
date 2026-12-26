import MarkdownIt, { type Token } from 'markdown-it';

// 저장된 글을 토큰으로 나눈다. 글은 이용자나 AI가 쓴 것이라 믿지 않는다.
// 화면이 오래 멈출 글이면 null을 돌려주고, 화면은 원문 그대로 보인다.
const MAX_NESTING = 50;
// 이보다 복잡한 글은 화면이 멈출 수 있어 원문 그대로 보인다.
const MAX_TOKENS = 30_000;
const LINE_BREAK = /\r\n?|[\u2028\u2029]/g;
// 그림 표시와 대괄호가 깊게 겹치고 줄이 많으면 markdown-it 15.1.0의 분석이 느렸다. 15.2.1에서 고쳐졌다.
// 이 검사는 버전과 무관하게 남겨 둔다. 걸리는 시간은 문단마다 (그림 시작 표시 수 x 글자 수)에 비례하므로, 합이 이 값을 넘으면 분석하지 않는다.
// 짝을 맞춰 깊이를 세지 않는다. 코드나 역슬래시로 닫는 괄호를 숨기면 속기 때문이다.
const MAX_IMAGE_COST = 1_000_000;
// 글 하나를 분석하는 동안 할 수 있는 일의 양이다. (블록 규칙을 부른 횟수 + 인용 규칙이 훑은 줄 수 x 2)로 센다. 한 줄 훑기가 한 번 부르기보다 두 배쯤 오래 걸린다.
// 인용이 섞인 글을 길게 반복하면 markdown-it 15.2.1이 남은 줄을 매번 다시 훑어 글 길이의 제곱으로 느려진다.
// 시간이 아니라 횟수로 세므로 어느 기기에서나 같은 글은 같은 결과로 보인다.
export const MAX_WORK = 30_000_000;
const LINE_WORK = 2;

// markdown-it 15.2.1의 블록 규칙과, 그 규칙이 끊을 수 있는 블록(alt)이다. 라이브러리가 바뀌면 시험이 알려 준다.
export const BLOCK_RULES: Readonly<Record<string, readonly string[]>> = {
  table: ['paragraph', 'reference'],
  code: [],
  fence: ['paragraph', 'reference', 'blockquote', 'list'],
  blockquote: ['paragraph', 'reference', 'blockquote', 'list'],
  hr: ['paragraph', 'reference', 'blockquote', 'list'],
  list: ['paragraph', 'reference', 'blockquote'],
  reference: [],
  html_block: ['paragraph', 'reference', 'blockquote'],
  heading: ['paragraph', 'reference', 'blockquote'],
  lheading: ['reference'],
  paragraph: [],
};

class WorkLimitError extends Error {}

export interface WorkMeter {
  work: number;
}
let meter: WorkMeter = { work: 0 };
// 방금 시작한 인용의 첫 줄이다. 인용 규칙은 훑은 범위를 안쪽 규칙에 끝 줄로 넘기므로, 첫 안쪽 호출에서 훑은 줄 수를 안다.
let quoteStart = -1;

function spend(amount: number) {
  meter.work += amount;
  if (meter.work > MAX_WORK) throw new WorkLimitError();
}

// 열어도 되는 주소면 실제로 열 주소를, 아니면 null을 돌려준다. 검사한 주소와 여는 주소가 같아야 한다.
// 브라우저는 https:/login처럼 //가 없는 주소를 지금 사이트 안 주소로 열므로, 웹 주소는 //가 있을 때만 받는다.
export function safeUrl(value: string): string | null {
  if (!/^(https?:\/\/|mailto:)/i.test(value)) return null;
  try {
    return new URL(value).href;
  } catch {
    return null;
  }
}

function createParser() {
  const parser = new MarkdownIt({ html: false, linkify: false, maxNesting: MAX_NESTING });
  parser.validateLink = (url) => safeUrl(url) !== null;
  const { ruler } = parser.block;
  for (const [name, alt] of Object.entries(BLOCK_RULES)) {
    // 라이브러리가 reference 함수인지 직접 비교해 다음 줄을 다르게 다룬다. 감싸면 결과가 달라지므로 그대로 둔다.
    if (name === 'reference') continue;
    // 순서에 기대지 않고 이름으로 원래 규칙을 꺼낸다.
    const source = new MarkdownIt().block.ruler;
    source.enableOnly(name);
    const [rule] = source.getRules('');
    const quote = name === 'blockquote';
    ruler.at(
      name,
      (state, startLine, endLine, silent) => {
        spend(1);
        if (silent) return rule(state, startLine, endLine, silent);
        if (quoteStart >= 0) {
          const scanned = (endLine - quoteStart) * LINE_WORK;
          quoteStart = -1;
          spend(scanned);
        }
        if (!quote) return rule(state, startLine, endLine, silent);
        quoteStart = startLine;
        const matched = rule(state, startLine, endLine, silent);
        quoteStart = -1;
        return matched;
      },
      { alt: [...alt] },
    );
  }
  return parser;
}

export const parser = createParser();

// 빈 줄로 나눈 문단마다 비용을 따로 센다.
function hasHeavyImages(text: string): boolean {
  let cost = 0;
  for (const paragraph of text.split(/\n[ \t]*\n/)) {
    cost += Math.min(paragraph.split('![').length - 1, MAX_NESTING) * paragraph.length;
    if (cost > MAX_IMAGE_COST) return true;
  }
  return false;
}

// 보일 수 없을 만큼 깊거나 큰 글이면 null이다. 라이브러리는 너무 깊은 내용을 말없이 버리므로, 그 전에 원문으로 돌린다.
// used에는 이 글에 쓴 일의 양이 남는다.
export function parseMarkdown(source: string, used: WorkMeter = { work: 0 }): Token[] | null {
  const text = source.replace(LINE_BREAK, '\n');
  if (hasHeavyImages(text)) return null;
  used.work = 0;
  meter = used;
  quoteStart = -1;
  let tokens: Token[];
  try {
    tokens = parser.parse(text, {});
  } catch (error) {
    // 한도를 넘은 글만 원문으로 돌린다. 다른 오류는 숨기지 않는다.
    if (error instanceof WorkLimitError) return null;
    throw error;
  }
  let count = 0;
  for (const token of tokens) {
    count += 1 + (token.children?.length ?? 0);
    if (count > MAX_TOKENS || (token.nesting === 1 && token.level >= MAX_NESTING - 1)) return null;
  }
  return tokens;
}
