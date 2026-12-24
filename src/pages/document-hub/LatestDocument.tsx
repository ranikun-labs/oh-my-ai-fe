import { useCallback } from 'react';
import { Link } from 'react-router';

import type { DocumentHubClient, DocumentSummary } from '@/lib/document-hub/types';

import { excerptOf } from './copy';
import { useLoad } from './useLoad';

interface LatestDocumentProps {
  client: DocumentHubClient;
  item: DocumentSummary;
  to: string;
  meta: string;
}

// 휴대폰 목록 맨 위에 크게 보이는 가장 최근 글. 목록에는 본문이 없어 한 번 더 읽고, 못 읽으면 제목만 보인다.
export function LatestDocument({ client, item, to, meta }: LatestDocumentProps) {
  const load = useCallback(() => client.getDocument(item.id), [client, item.id]);
  const { good } = useLoad(load);
  const excerpt = good ? excerptOf(good.content) : '';
  return (
    <Link id={`dh-item-${item.id}`} className="dh-lead" to={to}>
      <strong>{item.title}</strong>
      {excerpt ? <span className="dh-excerpt">{excerpt}</span> : null}
      <span>{meta}</span>
    </Link>
  );
}
