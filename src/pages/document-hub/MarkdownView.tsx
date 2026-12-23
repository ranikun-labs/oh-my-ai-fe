import { lazy, Suspense } from 'react';

import { byteLength, DOCUMENT_MAX_BYTES } from '@/lib/document-hub/limits';

import { HubLoading } from './parts';
import { SourceText } from './SourceText';

// 표시기는 글을 읽거나 미리 볼 때만 불러온다. 불러오지 못해도 글은 원문으로 읽을 수 있다.
const MarkdownText = lazy(() => import('./MarkdownText').catch(() => ({ default: SourceText })));

export function MarkdownView({ source }: { source: string }) {
  if (source.trim() === '') return <p className="dh-sub">아직 내용이 없어요.</p>;
  // 저장할 수 없을 만큼 큰 글은 미리보기에서도 분석하지 않는다.
  if (byteLength(source) > DOCUMENT_MAX_BYTES)
    return <SourceText source={source} reason="글이 너무 길어서 원문 그대로 보여 줘요." />;
  return (
    <Suspense fallback={<HubLoading label="글을 불러오고 있어요" />}>
      <MarkdownText source={source} />
    </Suspense>
  );
}
