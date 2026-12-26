// 파일 이름에 쓸 수 없는 글자를 빼고 .md를 붙인다. 서버의 내려받기 이름과 같은 규칙이다. 이용자나 AI가 정한 제목이라 그대로 믿지 않는다.
// 보이지 않는 글자(\p{C})도 뺀다. 글자 방향을 바꿔 확장자를 속이는 이름을 막는다.
const NAME_MAX_BYTES = 200;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

export function markdownFileName(title: string): string {
  const cleaned = title
    .normalize('NFC')
    .replace(/[\p{C}\\/:*?"<>|]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+/, '')
    .replace(/[. ]+$/, '')
    // 이미 .md로 끝나는 제목에 한 번 더 붙이지 않는다.
    .replace(/\.md$/i, '');
  const encoder = new TextEncoder();
  let name = '';
  let size = 0;
  for (const char of cleaned) {
    size += encoder.encode(char).length;
    if (size > NAME_MAX_BYTES) break;
    name += char;
  }
  name = name.replace(/[. ]+$/, '');
  if (name === '') name = 'document';
  return `${RESERVED.test(name) ? '_' : ''}${name}.md`;
}

// 원문 그대로를 브라우저에서 파일로 만든다. 서버를 부르지 않는다.
export function downloadMarkdown(title: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = markdownFileName(title);
  document.body.append(link);
  link.click();
  link.remove();
  // 바로 지우면 내려받기가 취소되는 브라우저가 있다.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
