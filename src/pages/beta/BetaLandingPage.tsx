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

// 랜딩 블록 상태 3종. 블록 단위 표시이며 F1~F6 배지(availability.ts)와 별개다.
type BlockStatus = 'available' | 'target' | 'future';

const BLOCK_STATUS_LABEL: Record<BlockStatus, string> = {
  available: '현재 제공',
  target: 'Beta 목표·검증 중',
  future: '향후 방향',
};

const BLOCK_STATUS_CLASS: Record<BlockStatus, string> = {
  available: 'beta-status-available',
  target: 'beta-status-preparing',
  future: 'beta-status-unconfirmed',
};

function BlockStatusBadge({ status }: { status: BlockStatus }) {
  return (
    <span className={`beta-status ${BLOCK_STATUS_CLASS[status]}`}>
      {BLOCK_STATUS_LABEL[status]}
    </span>
  );
}

// 공개 랜딩(`/`). Intro 시각 방향을 따른다.
// 정보 순서: 핵심 가치 → 사용자별 문제·도움·결과 → Private Beta 대상 → 현재 범위 → 실제 기능 → 제품 방향 → CTA.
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
        <ul className="beta-hero-aside" aria-label="사용 방식 요약">
          <li className="beta-card">
            <p className="beta-note">처음 쓰는 분</p>
            <p>업무별 사용법을 안내받는 방식이에요.</p>
            <BlockStatusBadge status="future" />
          </li>
          <li className="beta-card beta-card-mint">
            <p className="beta-note">개발자·전문 사용자</p>
            <p>Local Harness로 프로젝트 맥락을 재사용하고 작업을 검수해요.</p>
            <BlockStatusBadge status="available" />
          </li>
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="ways-title">
        <h2 id="ways-title" className="beta-h2">
          사용 방식은 두 가지예요
        </h2>
        <div className="beta-ways">
          <article className="beta-card" aria-labelledby="way-easy">
            <div className="beta-row">
              <h3 id="way-easy" className="beta-h3">
                EASY START
              </h3>
              <BlockStatusBadge status="future" />
            </div>
            <dl className="beta-kv">
              <dt>사용자 문제</dt>
              <dd>어떤 AI 기능을 어떻게 써야 할지 막막해요.</dd>
              <dt>Dev AI 도움</dt>
              <dd>문서 요약·리서치처럼 업무별 사용법을 안내해요.</dd>
              <dt>기대 결과</dt>
              <dd>처음 쓰는 사람도 바로 업무를 시작할 수 있어요.</dd>
            </dl>
          </article>
          <article className="beta-card beta-card-mint" aria-labelledby="way-deep">
            <div className="beta-row">
              <h3 id="way-deep" className="beta-h3">
                DEEP WORK
              </h3>
              <BlockStatusBadge status="available" />
            </div>
            <dl className="beta-kv">
              <dt>사용자 문제</dt>
              <dd>같은 맥락을 매번 설명하고, 설계·구현·검수 기록이 흩어져요.</dd>
              <dt>Dev AI 도움</dt>
              <dd>프로젝트 맥락을 재사용하고, 설계·구현·검수 절차를 따라 진행해요.</dd>
              <dt>기대 결과</dt>
              <dd>같은 작업을 더 적은 설명으로 이어가고 결과를 확인할 수 있어요.</dd>
            </dl>
            <p className="beta-note">이 방식은 Local Harness에서 현재 제공해요.</p>
          </article>
        </div>
      </section>

      <section className="beta-section beta-dark-band" aria-labelledby="beta-title">
        <h2 id="beta-title" className="beta-h2">
          Private Beta는 개발자 중심이에요
        </h2>
        <div className="beta-row">
          <BlockStatusBadge status="target" />
        </div>
        <p className="beta-lead">
          무료로 초대받은 외부 개발자 3~5명과 함께 Remote MCP 연결을 검증하는 단계예요. 초대받은
          개발자만 신청할 수 있어요.
        </p>
      </section>

      <section className="beta-section" aria-labelledby="now-title">
        <h2 id="now-title" className="beta-h2">
          지금 쓸 수 있는 것과 준비 중인 것
        </h2>
        <div className="beta-ways">
          <article className="beta-card beta-card-mint" aria-labelledby="way-local">
            <div className="beta-row">
              <h3 id="way-local" className="beta-h3">
                Local Harness
              </h3>
              <BlockStatusBadge status="available" />
            </div>
            <p>
              무료로 내 컴퓨터에 설치해 Claude Code·Codex 작업에 붙여 써요. 작업 절차, 검수, 기록을
              로컬에서 관리해요.
            </p>
          </article>
          <article className="beta-card beta-card-violet" aria-labelledby="way-remote">
            <div className="beta-row">
              <h3 id="way-remote" className="beta-h3">
                Remote MCP
              </h3>
              <BlockStatusBadge status="target" />
            </div>
            <p>
              설치 없이 문서 찾기 도구 1개를 Claude에서 쓰는 기능이에요. 연결 준비 중이며, Private
              Beta 기간에는 초대받은 계정만 연결하도록 계획하고 있어요.
            </p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
              연결 안내 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="features-title">
        <h2 id="features-title" className="beta-h2">
          실제로 할 수 있는 일 (F1~F6)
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

      <section className="beta-section" aria-labelledby="direction-title">
        <h2 id="direction-title" className="beta-h2">
          제품 방향
        </h2>
        <BlockStatusBadge status="future" />
        <p className="beta-lead">
          처음 쓰는 사람과 숙련된 사용자 모두를 위한 AI 활용 안내를 목표로 해요. 이 방향은 아직
          제공되는 기능이 아니에요.
        </p>
      </section>

      <section className="beta-section beta-dark-band beta-cta-band" aria-labelledby="cta-title">
        <h2 id="cta-title" className="beta-h2">
          지금 시작하기
        </h2>
        <div className="beta-ctas">
          <a
            className="beta-btn beta-btn-lime"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청
          </Link>
        </div>
      </section>
    </>
  );
}
