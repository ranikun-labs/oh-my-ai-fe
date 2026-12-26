import type { Token } from 'markdown-it';
import { createElement, useMemo, type ReactNode } from 'react';

import { parseMarkdown, safeUrl } from './markdown-parser';
import { SourceText } from './SourceText';
import { WideTable } from './WideTable';

// 저장된 글을 안전하게 보인다. 글은 이용자나 AI가 쓴 것이라 믿지 않는다.
// markdown-it은 글을 토큰으로 나누는 데만 쓴다. HTML 문자열을 만들지 않고, 아래에서 허용한 토큰만 React 요소로 바꾼다.
// - 원시 HTML은 글자로 둔다(html: false).
// - 링크는 http, https, mailto만 연다. 나머지는 원문 글자로 남는다.
// - 그림은 불러오지 않고 설명과 주소를 글자로 보인다.
const TASK = /^\[([ xX])\]\s/;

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
    try {
      const tokens = parseMarkdown(source);
      return tokens && toReact(tokens);
    } catch (error) {
      // React가 잡은 오류를 콘솔에 남긴다. 원래 메시지에는 글 내용이 섞일 수 있어 종류만 담아 다시 던진다.
      // eslint-disable-next-line preserve-caught-error -- cause로 붙이면 글 내용이 콘솔에 남는다.
      throw new Error(`Markdown failed: ${error instanceof Error ? error.name : 'unknown'}`);
    }
  }, [source]);
  if (content === null)
    return <SourceText source={source} reason="글이 복잡해서 원문 그대로 보여 줘요." />;
  return createElement('div', { className: 'dh-body' }, ...content);
}
