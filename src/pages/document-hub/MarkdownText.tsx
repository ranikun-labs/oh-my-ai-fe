import MarkdownIt, { type Token } from 'markdown-it';
import { createElement, useMemo, type ReactNode } from 'react';

import { SourceText } from './SourceText';
import { WideTable } from './WideTable';

// 저장된 글을 안전하게 보인다. 글은 이용자나 AI가 쓴 것이라 믿지 않는다.
// markdown-it은 글을 토큰으로 나누는 데만 쓴다. HTML 문자열을 만들지 않고, 아래에서 허용한 토큰만 React 요소로 바꾼다.
// - 원시 HTML은 글자로 둔다(html: false).
// - 링크는 http, https, mailto만 연다. 나머지는 원문 글자로 남는다.
// - 그림은 불러오지 않고 설명과 주소를 글자로 보인다.
const MAX_NESTING = 50;
// 이보다 복잡한 글은 화면이 멈출 수 있어 원문 그대로 보인다.
const MAX_TOKENS = 30_000;
const LINE_BREAK = /\r\n?|[\u2028\u2029]/g;
// 그림 표시와 대괄호가 깊게 겹치고 줄이 많으면 markdown-it 15.1.0의 분석이 느렸다. 15.2.1에서 고쳐졌다.
// 이 검사는 버전과 무관하게 남겨 둔다. 걸리는 시간은 문단마다 (그림 시작 표시 수 x 글자 수)에 비례하므로, 합이 이 값을 넘으면 분석하지 않는다.
// 짝을 맞춰 깊이를 세지 않는다. 코드나 역슬래시로 닫는 괄호를 숨기면 속기 때문이다.
const MAX_IMAGE_COST = 1_000_000;
// 인용 안의 코드 울타리(> ``` 또는 > ~~~)가 많은 문단은 markdown-it 15.2.1에서도 줄 수의 제곱에 비례해 느리다.
// 실측: 100KB 글 한 문단에 울타리 줄 약 14,000개는 6.6초, 약 2,000개는 0.2초 안팎이었다. 그래서 문단마다 (울타리 줄 수)^2 합을 본다.
const MAX_QUOTE_FENCE_COST = 4_000_000;
const QUOTE_FENCE = /^(?:[ \t]*>)+[ \t]*(?:`{3,}|~{3,})/;
const TASK = /^\[([ xX])\]\s/;

// 열어도 되는 주소면 실제로 열 주소를, 아니면 null을 돌려준다. 검사한 주소와 여는 주소가 같아야 한다.
// 브라우저는 https:/login처럼 //가 없는 주소를 지금 사이트 안 주소로 열므로, 웹 주소는 //가 있을 때만 받는다.
function safeUrl(value: string): string | null {
  if (!/^(https?:\/\/|mailto:)/i.test(value)) return null;
  try {
    return new URL(value).href;
  } catch {
    return null;
  }
}

const parser = new MarkdownIt({ html: false, linkify: false, maxNesting: MAX_NESTING });
parser.validateLink = (url) => safeUrl(url) !== null;

const TAGS: Record<string, string> = {
  paragraph_open: 'p',
  bullet_list_open: 'ul',
  blockquote_open: 'blockquote',
  thead_open: 'thead',
  tbody_open: 'tbody',
  tr_open: 'tr',
  strong_open: 'strong',
  em_open: 'em',
  s_open: 's',
};

const attr = (token: Token, name: string) => String(token.attrGet(name) ?? '');

// 빈 줄로 나눈 문단마다 비용을 따로 센다. 라이브러리 분석은 빈 줄에서 끊기므로 문단 단위 합이 실제 시간에 맞는다.
function isHeavy(text: string): boolean {
  let imageCost = 0;
  let fenceCost = 0;
  for (const paragraph of text.split(/\n[ \t]*\n/)) {
    imageCost += Math.min(paragraph.split('![').length - 1, MAX_NESTING) * paragraph.length;
    if (imageCost > MAX_IMAGE_COST) return true;
    const fences = paragraph.split('\n').filter((line) => QUOTE_FENCE.test(line)).length;
    fenceCost += fences * fences;
    if (fenceCost > MAX_QUOTE_FENCE_COST) return true;
  }
  return false;
}

// 보일 수 없을 만큼 깊거나 큰 글이면 null이다. 라이브러리는 너무 깊은 내용을 말없이 버리므로, 그 전에 원문으로 돌린다.
function parse(source: string): Token[] | null {
  try {
    const text = source.replace(LINE_BREAK, '\n');
    if (isHeavy(text)) return null;
    const tokens = parser.parse(text, {});
    let count = 0;
    for (const token of tokens) {
      count += 1 + (token.children?.length ?? 0);
      if (count > MAX_TOKENS || (token.nesting === 1 && token.level >= MAX_NESTING - 1))
        return null;
    }
    return tokens;
  } catch {
    return null;
  }
}

// 목록 항목이 [ ]나 [x]로 시작하면 할 일이다. 표시는 떼고 끝냈는지만 돌려준다.
function takeTask(tokens: Token[], at: number): boolean | null {
  const first = tokens[at + 2]?.type === 'inline' ? tokens[at + 2].children?.[0] : undefined;
  const mark = first?.type === 'text' ? TASK.exec(first.content) : null;
  if (!first || !mark) return null;
  first.content = first.content.slice(mark[0].length);
  return mark[1] !== ' ';
}

function open(token: Token, key: number, children: ReactNode[], task: boolean | null): ReactNode {
  const wrap = (tag: string, props: object = {}) =>
    createElement(tag, { key, ...props }, ...children);
  switch (token.type) {
    case 'heading_open':
      // 문서 제목이 h1이므로 본문 제목은 h2부터 시작한다.
      return wrap(`h${Math.min(Number(token.tag.slice(1)) + 1, 4)}`);
    case 'ordered_list_open':
      return wrap('ol', { start: Number(token.attrGet('start') ?? 1) });
    case 'list_item_open':
      if (task === null) return wrap('li');
      return (
        <li key={key} className="dh-task">
          <input
            type="checkbox"
            checked={task}
            disabled
            aria-label={task ? '끝낸 일' : '남은 일'}
          />
          {createElement('div', null, ...children)}
        </li>
      );
    case 'table_open':
      return <WideTable key={key}>{createElement('table', null, ...children)}</WideTable>;
    case 'th_open':
    case 'td_open': {
      const align = /^text-align:(left|center|right)$/.exec(attr(token, 'style'))?.[1];
      return wrap(token.tag === 'th' ? 'th' : 'td', align ? { style: { textAlign: align } } : {});
    }
    case 'link_open': {
      const href = safeUrl(attr(token, 'href'));
      if (href === null) return wrap('span');
      return wrap('a', {
        href,
        rel: 'noopener noreferrer nofollow',
        referrerPolicy: 'no-referrer',
        ...(href.startsWith('mailto:') ? {} : { target: '_blank' }),
      });
    }
    default:
      return wrap(TAGS[token.type] ?? 'span');
  }
}

function leaf(token: Token, key: number): ReactNode {
  switch (token.type) {
    case 'inline':
      return toReact(token.children ?? []);
    case 'softbreak':
    case 'hardbreak':
      return <br key={key} />;
    case 'hr':
      return <hr key={key} />;
    case 'code_inline':
      return <code key={key}>{token.content}</code>;
    case 'fence':
    case 'code_block':
      return (
        <pre key={key} tabIndex={0}>
          <code>{token.content.replace(/\n$/, '')}</code>
        </pre>
      );
    case 'image':
      return `(그림: ${token.content || '설명 없음'}, ${attr(token, 'src')})`;
    default:
      return token.content;
  }
}

// 여는 토큰과 닫는 토큰의 짝을 맞춰 요소로 묶는다.
function toReact(tokens: Token[]): ReactNode[] {
  const root: ReactNode[] = [];
  const stack: { token: Token; key: number; children: ReactNode[]; task: boolean | null }[] = [];
  tokens.forEach((token, key) => {
    const siblings = stack.at(-1)?.children ?? root;
    if (token.nesting === 1) {
      const task = token.type === 'list_item_open' ? takeTask(tokens, key) : null;
      stack.push({ token, key, children: [], task });
    } else if (token.nesting === -1) {
      const done = stack.pop();
      if (!done) return;
      const parent = stack.at(-1)?.children ?? root;
      // 촘촘한 목록의 문단은 p 없이 내용만 둔다.
      if (done.token.hidden) parent.push(...done.children);
      else parent.push(open(done.token, done.key, done.children, done.task));
    } else {
      const node = leaf(token, key);
      if (Array.isArray(node)) siblings.push(...(node as ReactNode[]));
      else siblings.push(node);
    }
  });
  return root;
}

export default function MarkdownText({ source }: { source: string }) {
  const content = useMemo(() => {
    const tokens = parse(source);
    return tokens && toReact(tokens);
  }, [source]);
  if (content === null)
    return <SourceText source={source} reason="글이 복잡해서 원문 그대로 보여 줘요." />;
  return createElement('div', { className: 'dh-body' }, ...content);
}
