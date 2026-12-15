import { Link } from 'react-router';

import {
  BETA_APPLICATION_AVAILABILITY,
  LOCAL_HARNESS_INSTALL_GUIDE_URL,
} from '@/constants/availability';
import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 공개 랜딩(`/`). 섹션 순서는 고정이다:
// Hero → Local Harness·Remote MCP → 핵심 가치 → EASY START·DEEP WORK → Private Beta CTA → Footer.
// 현재 제공(지금 사용 가능)과 향후 계획(V0.1 이후·준비 중)은 배지와 문구로 분리한다.
// 연결 성공처럼 보이는 표시와 내부 상태표(F1~F6)는 랜딩에 두지 않는다.
export function BetaLandingPage() {
  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Private Beta · 개발자 대상</span>
          <h1 id="hero-title">
            AI를 더 쉽게.
            <br />
            <span className="beta-accent-text">더 깊게.</span>
          </h1>
          <p className="beta-lead">
            프로젝트 맥락을 매번 설명하지 않아도, AI가 업무를 이해하고 일관된 방식으로 작업하도록
            돕습니다.
          </p>
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
              무료 베타 신청
            </Link>
            <a
              className="beta-btn beta-btn-second"
              href={LOCAL_HARNESS_INSTALL_GUIDE_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              Local Harness 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
            </a>
          </div>
        </div>
        <ul className="beta-hero-aside" aria-label="현재 제공과 준비 중 요약">
          <li className="beta-card beta-card-mint">
            <p className="beta-note">현재 제공</p>
            <p>Local Harness: 내 컴퓨터에 설치해 Claude Code·Codex 작업에 붙여 써요.</p>
            <span className="beta-status beta-status-available">지금 사용 가능</span>
          </li>
          <li className="beta-card beta-card-violet">
            <p className="beta-note">준비 중</p>
            <p>Remote MCP: 설치 없이 문서 찾기 도구를 연결하는 기능이에요.</p>
            <span className="beta-status beta-status-preparing">
              Private Beta(초대제) · 준비 중
            </span>
          </li>
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="now-title">
        <h2 id="now-title" className="beta-h2">
          지금 사용할 수 있는 것과 준비 중인 것
        </h2>
        <div className="beta-ways">
          <article className="beta-card beta-card-mint" aria-labelledby="way-local">
            <div className="beta-row">
              <h3 id="way-local" className="beta-h3">
                Local Harness
              </h3>
              <span className="beta-status beta-status-available">지금 사용 가능</span>
            </div>
            <p>
              내 컴퓨터에 설치해 Claude Code·Codex 작업에 붙여 써요. 프로젝트 맥락, 작업 절차, 검수
              기록을 로컬에서 관리해요.
            </p>
            <a
              className="beta-link"
              href={LOCAL_HARNESS_INSTALL_GUIDE_URL}
              rel="noopener noreferrer"
              target="_blank"
            >
              설치 가이드 보기<span className="beta-sr-only"> (새 탭에서 열림)</span>
            </a>
          </article>
          <article className="beta-card beta-card-violet" aria-labelledby="way-remote">
            <div className="beta-row">
              <h3 id="way-remote" className="beta-h3">
                Remote MCP
              </h3>
              <span className="beta-status beta-status-preparing">
                Private Beta(초대제) · 준비 중
              </span>
            </div>
            <p>
              설치 없이 Claude에서 문서 찾기 도구 1개를 쓰는 기능이에요. 연결 준비 중이며, Private
              Beta 기간에는 초대받은 계정만 연결하도록 계획하고 있어요.
            </p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
              연결 안내 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="value-title">
        <h2 id="value-title" className="beta-h2">
          반복 설명은 줄이고, 작업에 집중하세요
        </h2>
        <p className="beta-note">아래 세 가지는 Local Harness에서 지금 제공하는 범위예요.</p>
        <ul className="beta-feature-list">
          <li className="beta-feature-row">
            <div>
              <h3 className="beta-h3">프로젝트 맥락과 기존 결정 재사용</h3>
              <p>설계·결정 기록을 저장해 다음 작업에서 같은 설명을 반복하지 않아도 이어가요.</p>
            </div>
          </li>
          <li className="beta-feature-row">
            <div>
              <h3 className="beta-h3">일관된 개발 절차와 코드 검수</h3>
              <p>설계, 구현, 테스트, 검수 순서를 따라 진행하고 결과를 확인할 수 있어요.</p>
            </div>
          </li>
          <li className="beta-feature-row">
            <div>
              <h3 className="beta-h3">목표 중심의 연속 작업</h3>
              <p>사용자가 명시적으로 승인한 목표를 승인 범위 안에서 이어서 진행해요.</p>
            </div>
          </li>
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="ways-title">
        <h2 id="ways-title" className="beta-h2">
          더 쉽게 시작하고, 더 깊게 활용하도록
        </h2>
        <p className="beta-note">
          아래 두 방식은 V0.1 이후 제공 형태 계획이에요. Local Harness의 현재 기능은 위에서 바로 쓸
          수 있어요.
        </p>
        <div className="beta-ways">
          <article className="beta-card" aria-labelledby="way-easy">
            <div className="beta-row">
              <h3 id="way-easy" className="beta-h3">
                EASY START
              </h3>
              <span className="beta-status beta-status-unconfirmed">V0.1 이후</span>
            </div>
            <dl className="beta-kv">
              <dt>대상</dt>
              <dd>일반 사용자·입문자</dd>
              <dt>사용자 문제</dt>
              <dd>어떤 AI 기능을 어떻게 써야 할지 막막해요.</dd>
              <dt>계획된 도움</dt>
              <dd>문서 요약·리서치처럼 업무별 사용법을 안내해요.</dd>
            </dl>
          </article>
          <article className="beta-card beta-card-mint" aria-labelledby="way-deep">
            <div className="beta-row">
              <h3 id="way-deep" className="beta-h3">
                DEEP WORK
              </h3>
              <span className="beta-status beta-status-unconfirmed">V0.1 이후</span>
            </div>
            <dl className="beta-kv">
              <dt>대상</dt>
              <dd>개발자·전문 사용자</dd>
              <dt>사용자 문제</dt>
              <dd>같은 맥락을 매번 설명하고, 설계·구현·검수 기록이 흩어져요.</dd>
              <dt>계획된 도움</dt>
              <dd>
                지금 Local Harness에서 쓰는 맥락·검수 흐름을 Remote MCP 등으로 넓혀 더 복잡한
                업무까지 이어가요.
              </dd>
            </dl>
          </article>
        </div>
      </section>

      <section className="beta-section beta-dark-band" aria-labelledby="beta-title">
        <h2 id="beta-title" className="beta-h2">
          Private Beta는 개발자 중심이에요
        </h2>
        <div className="beta-row">
          <span className="beta-status beta-status-preparing">Private Beta(초대제) · 준비 중</span>
        </div>
        <p className="beta-lead">
          무료로 소수의 외부 개발자와 함께 Remote MCP 연결을 검증하는 단계예요. 신청 접수가 열리면,
          검토해 승인된 분께 초대 링크를 보내드려요.
        </p>
        {BETA_APPLICATION_AVAILABILITY === 'preparing' ? (
          <p className="beta-note">
            신청 접수는 아직 준비 중이에요. 신청 화면에서 상태를 안내해요.
          </p>
        ) : null}
        <div className="beta-ctas">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청
          </Link>
        </div>
      </section>

      <section className="beta-section" aria-label="랜딩 하단 안내">
        <p className="beta-note">oh-my-ai</p>
        <dl className="beta-kv">
          <dt>소스</dt>
          <dd>
            <a
              className="beta-link"
              href="https://github.com/ranikun-labs/oh-my-ai"
              rel="noopener noreferrer"
              target="_blank"
            >
              GitHub 저장소<span className="beta-sr-only"> (새 탭에서 열림)</span>
            </a>
          </dd>
          <dt>문의</dt>
          <dd>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</dd>
        </dl>
      </section>
    </>
  );
}
