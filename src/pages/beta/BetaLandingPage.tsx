import { Link } from 'react-router';

import {
  FEATURE_PREVIEW_CARDS,
  FEATURE_SUPPORT_LABEL,
  LOCAL_HARNESS_DOCS_URL,
  type FeatureSupport,
} from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 제품 상태 배지 색. 상태마다 다르게 두고, 문구·매핑은 availability.ts에서만 관리한다.
const SUPPORT_BADGE_CLASS: Record<FeatureSupport, string> = {
  local: 'beta-status-available',
  beta_planned: 'beta-status-preparing',
  partial: 'beta-status-documented',
  future: 'beta-status-unconfirmed',
};

// 공개 랜딩(`/`). Intro 시각 방향을 따른다. 정보 순서: 핵심 가치 → 지금 쓸 수 있는 것 → 기능 → 차이 → 예시 → CTA.
export function BetaLandingPage() {
  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Private Beta</span>
          <h1 id="hero-title">
            AI를 더 쉽게.
            <br />
            <span className="beta-accent-text">더 깊게.</span>
          </h1>
          <p className="beta-lead">
            처음 쓰는 사람에게는 쉬운 시작을, 이미 능숙한 사람에게는 더 깊고 효율적인 활용을
            돕습니다. 지금은 개발자 중심으로 작게 시작해요.
          </p>
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
              무료 베타 신청
            </Link>
            <a
              className="beta-btn beta-btn-second"
              href={LOCAL_HARNESS_DOCS_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
            </a>
          </div>
        </div>
      </section>

      <section className="beta-section beta-dark-band" aria-labelledby="now-title">
        <h2 id="now-title" className="beta-h2">
          지금 쓸 수 있는 것과 Private Beta
        </h2>
        <div className="beta-ways">
          <article className="beta-card beta-card-mint" aria-labelledby="way-local">
            <div className="beta-row">
              <h3 id="way-local" className="beta-h3">
                Local Harness
              </h3>
              <span className="beta-status beta-status-available">지금 사용 가능 · 무료</span>
            </div>
            <p>
              내 컴퓨터에 설치해 Claude Code·Codex 작업에 붙여 써요. Hook·파일 작업·Worker·세션
              관제는 Local Harness에서만 제공해요.
            </p>
          </article>
          <article className="beta-card beta-card-violet" aria-labelledby="way-remote">
            <div className="beta-row">
              <h3 id="way-remote" className="beta-h3">
                Remote MCP · Private Beta
              </h3>
              <span className="beta-status beta-status-preparing">외부 개발자 3~5명 대상</span>
            </div>
            <p>
              설치 없이 문서 찾기 도구 1개를 Claude에서 쓰는 기능을 Private Beta로 제공할
              예정이에요. 연결 준비 중이며, 초대받은 개발자만 신청할 수 있어요.
            </p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
              연결 안내 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="features-title">
        <h2 id="features-title" className="beta-h2">
          할 수 있는 일 (F1~F6)
        </h2>
        <p className="beta-note">
          배지는 현재 제공 상태예요. 예시 요청은 기능을 설명하기 위한 문구예요.
        </p>
        <ul className="beta-feature-list">
          {FEATURE_PREVIEW_CARDS.map((card) => (
            <li key={card.id} className="beta-feature-row" aria-labelledby={`feature-${card.id}`}>
              <div>
                <h3 id={`feature-${card.id}`} className="beta-h3">
                  {card.id} {card.title}
                </h3>
                <p className="beta-note">
                  예시 요청: <code className="beta-code">{card.example}</code>
                </p>
              </div>
              <div className="beta-row">
                {card.support.map((support) => (
                  <span key={support} className={`beta-status ${SUPPORT_BADGE_CLASS[support]}`}>
                    {FEATURE_SUPPORT_LABEL[support]}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="difference-title">
        <h2 id="difference-title" className="beta-h2">
          Local Harness와 Remote MCP는 무엇이 다른가요
        </h2>
        <div className="beta-ways">
          <article className="beta-card">
            <h3 className="beta-h3">Local Harness</h3>
            <p>내 컴퓨터에서 실행돼요. 작업 절차, 검수, 기록을 로컬에서 관리해요.</p>
          </article>
          <article className="beta-card">
            <h3 className="beta-h3">Remote MCP</h3>
            <p>
              Claude에 연결해 문서 찾기 도구를 쓰는 기능으로, 연결 준비 중이에요. Private Beta
              기간에는 초대받은 계정만 연결하도록 계획하고 있어요.
            </p>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="scope-title">
        <h2 id="scope-title" className="beta-h2">
          예시와 범위
        </h2>
        <p className="beta-lead">
          예: “이 설계 문서에서 결정 사항만 뽑아 줘”처럼 현재 있는 기능으로 할 수 있는 일을 예시로
          보여줘요. 아직 없는 기능은 예정으로 표시해요.
        </p>
        <p className="beta-note">
          장기 비전: 처음 쓰는 사람과 숙련된 사용자 모두를 위한 AI 활용 안내입니다. 현재 제공 기능이
          아니에요.
        </p>
      </section>

      <section className="beta-section beta-dark-band beta-cta-band" aria-labelledby="cta-title">
        <h2 id="cta-title" className="beta-h2">
          지금 시작하기
        </h2>
        <div className="beta-ctas">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청
          </Link>
          <a
            className="beta-btn beta-btn-lime"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
        </div>
      </section>
    </>
  );
}
