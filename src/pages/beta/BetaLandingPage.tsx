import { Link } from 'react-router';

import {
  FEATURE_PREVIEW_CARDS,
  FEATURE_SUPPORT_LABEL,
  LOCAL_HARNESS_DOCS_URL,
  type FeatureSupport,
} from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 제공 구분별 배지 색. 색은 상태마다 다르게 두고, 문구·매핑은 availability.ts에서만 관리한다.
const SUPPORT_BADGE_CLASS: Record<FeatureSupport, string> = {
  local: 'beta-status-available',
  beta_planned: 'beta-status-preparing',
  partial: 'beta-status-documented',
  future: 'beta-status-unconfirmed',
};

// 공개 랜딩(`/`). 후보 시안 B(home.html) 구조를 옮겼다. 후보, 미승인.
export function BetaLandingPage() {
  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Private Beta</span>
          <h1 id="hero-title">
            맡기면 일하고,
            <br />
            검수까지 거쳐 돌려드려요
          </h1>
          <p className="beta-lead">
            oh-my-ai는 AI 작업에 절차·검수·기록을 붙여 주는 하네스예요. 지금은 무료 Private Beta로
            운영해요.
          </p>
          <ol className="beta-row beta-note" aria-label="작업 흐름">
            <li>① 맡기고</li>
            <li>→ ② 일하고</li>
            <li>→ ③ 검수</li>
          </ol>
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
        <div aria-hidden="true" role="presentation">
          <svg viewBox="0 0 440 340" focusable="false" style={{ width: '100%', height: 'auto' }}>
            <defs>
              <linearGradient id="beta-g-violet" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#5b4ae0" />
                <stop offset="1" stopColor="#ff8a6b" />
              </linearGradient>
              <linearGradient id="beta-g-mint" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#2fbf9b" />
                <stop offset="1" stopColor="#ffcf5a" />
              </linearGradient>
            </defs>
            <path
              d="M92 64c58-40 150-26 188 30 30 44 8 102-46 120-60 20-150 10-178-46-18-38-6-80 36-104z"
              fill="url(#beta-g-violet)"
              opacity=".92"
            />
            <path
              d="M232 150c44-30 128-22 160 26 26 40 0 94-56 104-52 10-112-6-126-52-8-28 2-58 22-78z"
              fill="url(#beta-g-mint)"
              opacity=".9"
            />
            <path
              d="M150 214c30-14 70-4 82 24 12 30-14 58-48 60-34 2-62-20-60-46 1-16 10-30 26-38z"
              fill="#ff8a6b"
              opacity=".85"
            />
            <g fill="#ffffff" opacity=".92">
              <rect x="128" y="104" width="96" height="58" rx="16" />
              <rect x="262" y="176" width="96" height="58" rx="16" />
              <circle cx="186" cy="256" r="22" />
            </g>
            <g
              fill="none"
              stroke="#5b4ae0"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M146 126h52M146 142h34" />
              <path d="M280 198h54M280 214h30" />
              <path d="M176 256l7 7 13-14" />
            </g>
          </svg>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="features-title">
        <h2 id="features-title" className="beta-h2">
          이런 일을 맡길 수 있어요
        </h2>
        <p className="beta-note">배지는 현재 제공 상태이고, 예시 요청은 기능 소개용 문구예요.</p>
        <ul className="beta-ways beta-feature-list">
          {FEATURE_PREVIEW_CARDS.map((card) => (
            <li key={card.id} className="beta-card" aria-labelledby={`feature-${card.id}`}>
              <div className="beta-row">
                <h3 id={`feature-${card.id}`} className="beta-h3">
                  {card.id} {card.title}
                </h3>
              </div>
              <p>
                예시 요청: <code className="beta-code">{card.example}</code>
              </p>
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

      <section className="beta-section" aria-labelledby="ways-title">
        <h2 id="ways-title" className="beta-h2">
          두 가지 길로 시작해요
        </h2>
        <div className="beta-ways">
          <article className="beta-card beta-card-mint" aria-labelledby="way-local">
            <div className="beta-row">
              <h3 id="way-local" className="beta-h3">
                Local Harness
              </h3>
              <span className="beta-status beta-status-preparing">지금 사용 가능 · 무료</span>
            </div>
            <p>
              내 컴퓨터에 설치해 Claude Code·Codex 작업에 붙여 써요. Hook·파일 작업·Worker·세션
              관제는 Local Harness에서만 제공해요.
            </p>
            <a
              className="beta-btn beta-btn-second"
              href={LOCAL_HARNESS_DOCS_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
            </a>
          </article>
          <article className="beta-card beta-card-violet" aria-labelledby="way-remote">
            <div className="beta-row">
              <h3 id="way-remote" className="beta-h3">
                Remote MCP
              </h3>
              <span className="beta-status beta-status-preparing">Beta · 승인 후 연결</span>
            </div>
            <p>설치 없이 문서 찾기 도구 1개만 Beta로 제공할 예정이에요.</p>
            <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.connect}>
              MCP 연결 안내 보기
            </Link>
          </article>
        </div>
      </section>
    </>
  );
}
