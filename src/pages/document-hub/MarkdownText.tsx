import type { ReactNode } from 'react';

// 저장된 글을 안전하게 보이는 최소 표시기. 제목·목록·굵게·코드·링크만 React 요소로 바꾸고 나머지는 글자 그대로 둔다.
// HTML을 해석하지 않고, 그림과 외부 자료를 불러오지 않는다. 전체 표시기 선택은 다음 작업이다.
const INLINE = /(!?)\[([^[\]\n]*)\]\(([^()\s]+)\)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;

function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    const [whole, image, label, target, bold, code] = match;
    out.push(text.slice(from, match.index));
    from = match.index + whole.length;
    const href = target === undefined ? null : safeUrl(target);
    if (bold !== undefined) out.push(<strong key={match.index}>{bold}</strong>);
    else if (code !== undefined) out.push(<code key={match.index}>{code}</code>);
    else if (image) out.push(`(그림: ${label || '설명 없음'})`);
    else if (href)
      out.push(
        <a
          key={match.index}
          href={href}
          target="_blank"
          rel="noopener noreferrer nofollow"
          referrerPolicy="no-referrer"
        >
          {label || href}
        </a>,
      );
    else out.push(whole);
  }
  out.push(text.slice(from));
  return out;
}

// 표시 뒤 공백 하나만 정규식이 읽고 나머지는 trim이 지운다. 공백이 아주 많은 줄에서도 되돌아가며 다시 찾지 않는다.
const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;
const FENCE = /^\s*```/;
const HEADING = /^(#{1,6})\s(.*)$/s;
const BULLET = /^\s*[-*]\s(.*)$/s;
const NUMBER = /^\s*(\d{1,9})[.)]\s(.*)$/s;

function blocks(source: string): ReactNode[] {
  const lines = source.split(LINE_BREAK);
  const out: ReactNode[] = [];
  let i = 0;
  const isText = (line: string) =>
    line.trim() !== '' && ![FENCE, HEADING, BULLET, NUMBER].some((rule) => rule.test(line));

  while (i < lines.length) {
    const line = lines[i];
    const start = i;
    const heading = HEADING.exec(line);
    if (line.trim() === '') {
      i += 1;
    } else if (FENCE.test(line)) {
      i += 1;
      while (i < lines.length && !FENCE.test(lines[i])) i += 1;
      out.push(
        <pre key={start} tabIndex={0}>
          <code>{lines.slice(start + 1, i).join('\n')}</code>
        </pre>,
      );
      i += 1;
    } else if (heading) {
      // 문서 제목이 h1이므로 본문 제목은 h2부터 시작한다.
      const Tag = (['h2', 'h3', 'h4'] as const)[Math.min(heading[1].length, 3) - 1];
      out.push(<Tag key={start}>{inline(heading[2].trim())}</Tag>);
      i += 1;
    } else if (BULLET.test(line)) {
      const items: string[] = [];
      for (let m = BULLET.exec(line); m; m = i < lines.length ? BULLET.exec(lines[i]) : null) {
        items.push(m[1].trim());
        i += 1;
      }
      out.push(
        <ul key={start}>
          {items.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ul>,
      );
    } else if (NUMBER.test(line)) {
      const items: string[] = [];
      const first = Number(NUMBER.exec(line)![1]);
      for (let m = NUMBER.exec(line); m; m = i < lines.length ? NUMBER.exec(lines[i]) : null) {
        items.push(m[2].trim());
        i += 1;
      }
      out.push(
        <ol key={start} start={first}>
          {items.map((item, index) => (
            <li key={index}>{inline(item)}</li>
          ))}
        </ol>,
      );
    } else {
      while (i < lines.length && isText(lines[i])) i += 1;
      out.push(<p key={start}>{inline(lines.slice(start, i).join('\n'))}</p>);
    }
  }
  return out;
}

export function MarkdownText({ source }: { source: string }) {
  return <div className="dh-body">{blocks(source)}</div>;
}
