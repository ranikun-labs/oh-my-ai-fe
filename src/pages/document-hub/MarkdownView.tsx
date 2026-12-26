import { Component, lazy, Suspense, type ReactNode } from 'react';

import { byteLength, DOCUMENT_MAX_BYTES } from '@/lib/document-hub/limits';

import { HubLoading } from './parts';
import { SourceText } from './SourceText';

// 표시기는 글을 읽거나 미리 볼 때만 불러온다. 불러오지 못해도 글은 원문으로 읽을 수 있다.
const MarkdownText = lazy(() => import('./MarkdownText').catch(() => ({ default: SourceText })));

interface BoundaryProps {
  source: string;
  children: ReactNode;
}

// 표시기에서 오류가 나면 이 글만 원문으로 보인다. 없으면 앱 전체가 비고 저장하지 않은 글이 사라진다.
class MarkdownBoundary extends Component<BoundaryProps, { failed: boolean; source: string }> {
  state = { failed: false, source: this.props.source };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // 글이 바뀌면 다시 서식으로 보여 본다.
  static getDerivedStateFromProps({ source }: BoundaryProps, state: { source: string }) {
    return source === state.source ? null : { failed: false, source };
  }

  render() {
    const { source, children } = this.props;
    if (!this.state.failed) return children;
    return <SourceText source={source} reason="서식을 보여 줄 수 없어서 원문 그대로 보여 줘요." />;
  }
}

export function MarkdownView({ source }: { source: string }) {
  if (source.trim() === '') return <p className="dh-sub">아직 내용이 없어요.</p>;
  // 저장할 수 없을 만큼 큰 글은 미리보기에서도 분석하지 않는다.
  if (byteLength(source) > DOCUMENT_MAX_BYTES)
    return <SourceText source={source} reason="글이 너무 길어서 원문 그대로 보여 줘요." />;
  return (
    <MarkdownBoundary source={source}>
      <Suspense fallback={<HubLoading label="글을 불러오고 있어요" />}>
        <MarkdownText source={source} />
      </Suspense>
    </MarkdownBoundary>
  );
}
