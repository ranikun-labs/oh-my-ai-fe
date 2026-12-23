import { lazy, Suspense } from 'react';

import { HubLoading } from './parts';

// 표시기는 글을 읽거나 미리 볼 때만 불러온다. 불러오지 못해도 글은 원문으로 읽을 수 있다.
const MarkdownText = lazy(() => import('./MarkdownText').catch(() => ({ default: SourceText })));

function SourceText({ source }: { source: string }) {
  return (
    <div className="dh-body">
      <p>{source}</p>
    </div>
  );
}

export function MarkdownView({ source }: { source: string }) {
  if (source.trim() === '') return <p className="dh-sub">아직 내용이 없어요.</p>;
  return (
    <Suspense fallback={<HubLoading label="글을 불러오고 있어요" />}>
      <MarkdownText source={source} />
    </Suspense>
  );
}
