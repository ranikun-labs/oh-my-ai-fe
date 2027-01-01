import { Link } from 'react-router';

import { V01_FEATURE_AVAILABILITY, V01_FEATURE_COPY } from '@/constants/availability';
import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS, buildGuideSectionPath } from '@/constants/routes';

const situations = [
  {
    title: '시작하기 전에 빠진 점을 찾고 싶어요',
    detail: '계획을 보여 주고 놓친 조건이나 문제가 될 부분을 물어보세요.',
  },
  {
    title: '어려운 내용을 쉽게 설명하고 싶어요',
    detail: '누가 읽을지 알려 주고, 필요한 내용부터 쉽게 풀어 달라고 요청해 보세요.',
  },
  {
    title: '오늘 한 일을 정리하고 싶어요',
    detail: '작업 기록을 모아 무엇을 했고 다음에 무엇을 할지 정리해 보세요.',
  },
  {
    title: '개발 작업을 어떤 순서로 할지 알고 싶어요',
    detail: '작업 목표를 알려 주고, 진행 순서와 확인할 항목을 물어보세요.',
  },
] as const;

export function FeaturesPage() {
  return (
    <article className="beta-section" aria-labelledby="features-title">
      <div className="beta-page-head">
        <p className="beta-eyebrow">기능 소개</p>
        <h1 className="beta-page-title" id="features-title">
          Dev AI로 무엇을 할 수 있나요?
        </h1>
        <p className="beta-lead">{V01_FEATURE_COPY[V01_FEATURE_AVAILABILITY].listNote}</p>
        <div className="beta-actions">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.connect}>
            AI 연결 방법 보기
          </Link>
        </div>
      </div>
      <ul className="beta-topic-grid">
        {situations.map(({ title, detail }) => (
          <li key={title} className="beta-panel">
            <h2 className="beta-h3">{title}</h2>
            <p>{detail}</p>
            <Link className="beta-link" to={buildGuideSectionPath('features')}>
              요청 예시 보기<span className="beta-sr-only"> · {title}</span>
            </Link>
          </li>
        ))}
        {DOCUMENT_HUB_OPEN ? (
          <li className="beta-panel">
            <h2 className="beta-h3">완성한 글을 저장하고 다시 쓰고 싶어요</h2>
            <p>글을 복사해 문서 허브에서 직접 저장하세요. 필요한 때 웹에서 다시 열 수 있어요.</p>
            <Link className="beta-link" to={DOCUMENT_HUB_PATHS.home}>
              문서 허브 열기
            </Link>
          </li>
        ) : null}
      </ul>
    </article>
  );
}
