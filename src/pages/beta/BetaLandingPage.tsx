import { Link } from 'react-router';

import {
  BETA_APPLICATION_AVAILABILITY,
  V01_FEATURE_AVAILABILITY,
  V01_FEATURE_AVAILABILITY_LABEL,
} from '@/constants/availability';
import { APPLY_INVITE_ENTRY_VISIBLE } from '@/constants/devai-auth';
import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS, buildBetaNoticePath, buildGuideSectionPath } from '@/constants/routes';

// Dev AI 공개 홈(`/`). 섹션 순서는 고정이다:
// 1 핵심 가치 → 2 업무 활용 예시 → 3 일반 사용자·개발자 진입 → 4 기능 4개 → 5 이용 방법 → 6 무료 Open Beta → 7 고객 지원.
// CTA는 라우트 상수나 buildGuideSectionPath로만 연결한다. 개인정보 안내는 신청 화면의 고지 영역(#notice-title)을 가리킨다.
// 기능 4개는 출시 전이라 섹션 제목 옆에 한 번만 'V0.1 출시 예정'을 붙인다.

const V01_FEATURES = [
  { title: '문서 찾기', body: 'Dev AI에 정리된 업무 가이드와 기준 문서를 찾아 안내해요.' },
  { title: '작업 경로', body: '어떤 방식으로 시작할지 확인하고 안내해요.' },
  { title: '절차', body: '진행 순서와 확인 항목을 안내해요.' },
  { title: '검수 확인', body: '결과가 정해진 형식을 갖췄는지 참고용으로 확인해요.' },
] as const;

const EXAMPLES = [
  {
    kicker: '보고서 정리',
    title: '결론과 핵심부터 정리하기',
    request: '이 보고서를 결론과 핵심부터 정리해 줘.',
  },
  {
    kicker: '문서 작성',
    title: '읽기 쉬운 한국어로 다듬기',
    request: '이 글을 처음 읽는 사람도 이해할 수 있는 한국어로 다듬어 줘.',
  },
  {
    kicker: '개발 착수',
    title: '구현 전에 확인할 것',
    request: '이 기능을 구현하기 전에 확인할 개발 절차를 알려 줘.',
  },
] as const;

export function BetaLandingPage() {
  // 신청 API가 켜지기 전에는 신청 버튼을 가짜 성공으로 보여주지 않는다. 대신 상태와 안내 화면으로 보낸다.
  const applyOpen = BETA_APPLICATION_AVAILABILITY === 'available';
  const applyLabel = applyOpen ? '무료 베타 신청' : '베타 신청 안내';
  // Dev AI 인증 연결이 켜진 경로에서는 신청·초대 진입을 기본 경로에서 뺀다(라우트는 유지). 꺼짐(기본)에서는 항상 보인다.
  const entryVisible = APPLY_INVITE_ENTRY_VISIBLE;
  const applyStatusLabel = !entryVisible
    ? '가입 기능 준비 중'
    : applyOpen
      ? '신청 접수 중'
      : '신청 접수 준비 중';
  // 베타 OFF일 때 홈의 1차 행동은 가이드, 신청 안내는 2차다. ON이면 신청이 1차다.
  // 신청 진입이 숨겨진 경로에서는 접수가 열려 있어도(applyOpen) 1차 버튼을 신청으로 쓰지 않는다.
  const heroPrimary =
    applyOpen && entryVisible
      ? { label: applyLabel, to: BETA_ROUTE_PATHS.beta }
      : { label: '사용 가이드 보기', to: BETA_ROUTE_PATHS.guide };
  const heroSecondary = applyOpen
    ? { label: '사용 가이드 보기', to: BETA_ROUTE_PATHS.guide }
    : { label: applyLabel, to: BETA_ROUTE_PATHS.beta };

  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Open Beta</span>
          <h1 id="hero-title">AI와 일하는 방법을, 더 명확하게.</h1>
          <p className="beta-lead">
            Dev AI는 평소 쓰는 AI에 업무 지식, 진행 절차, 확인 기준을 연결해요.
          </p>
          <p className="beta-scope">
            Open Beta는 운영자 승인 없이 이메일 인증 후 이용하는 방식이에요. 가입·로그인은 열리는
            대로 안내드릴게요. 연결은 Claude를 먼저 검증하고, 다른 AI는 연결 검증 예정이에요.
          </p>
          <p className="beta-note">
            Dev AI는 업무 방법을 확인하고 안내하며, 실제 작업은 연결한 AI가 수행한다.
          </p>
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-primary" to={heroPrimary.to}>
              {heroPrimary.label}
            </Link>
            {entryVisible ? (
              <Link className="beta-btn beta-btn-second" to={heroSecondary.to}>
                {heroSecondary.label}
              </Link>
            ) : null}
          </div>
          <p className="beta-status-line">
            <span className="beta-dot" aria-hidden="true" />
            <span>{applyStatusLabel}</span>
          </p>
        </div>
        <figure className="beta-flow" aria-labelledby="flow-caption">
          <p className="beta-example-tag">예시 그림 · 실제 AI 응답 아님</p>
          <p className="beta-flow-q">“이번 작업을 어떤 순서로 진행하면 좋을까?”</p>
          <ol className="beta-flow-steps">
            <li>목표와 필요한 자료 확인</li>
            <li>작업 순서와 확인 항목 정리</li>
            <li>완료 기준에 맞춰 결과 점검</li>
          </ol>
          <figcaption id="flow-caption" className="beta-flow-caption">
            Dev AI가 안내하려는 흐름을 나타낸 그림이에요.
          </figcaption>
        </figure>
      </section>

      <section className="beta-section beta-band" aria-labelledby="examples-title">
        <h2 id="examples-title" className="beta-h2">
          실제 업무에서는 이렇게 써요
        </h2>
        <p className="beta-example-tag">예시 화면 · 실제 AI 응답 아님</p>
        <div className="beta-grid-3">
          {EXAMPLES.map((example) => (
            <article key={example.kicker} className="beta-card">
              <p className="beta-kicker">{example.kicker}</p>
              <h3 className="beta-h3">{example.title}</h3>
              <p className="beta-quote">“{example.request}”</p>
            </article>
          ))}
        </div>
      </section>

      <section className="beta-section" aria-labelledby="entry-title">
        <h2 id="entry-title" className="beta-h2">
          어디서부터 시작할지 고르세요
        </h2>
        <div className="beta-ways">
          <article className="beta-card">
            <p className="beta-kicker">일반 사용자</p>
            <h3 className="beta-h3">AI를 더 쉽게 시작하고 싶다면</h3>
            <p>보고서 정리, 한국어 다듬기, 회의 메모 정리에 쓸 요청 방법부터 안내해요.</p>
            <Link className="beta-link" to={buildGuideSectionPath('general')}>
              일반 사용자 가이드 보기
            </Link>
          </article>
          <article className="beta-card">
            <p className="beta-kicker">개발자</p>
            <h3 className="beta-h3">개발 업무를 체계적으로 하고 싶다면</h3>
            <p>설계, 구현, 테스트, 검수 순서에 맞춘 확인 항목과 서버 등록 방법을 안내해요.</p>
            <Link className="beta-link" to={buildGuideSectionPath('developer')}>
              개발자 가이드 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="features-title">
        <h2 id="features-title" className="beta-h2">
          핵심 기능 4가지{' '}
          <span className="beta-badge">
            {V01_FEATURE_AVAILABILITY_LABEL[V01_FEATURE_AVAILABILITY]}
          </span>
        </h2>
        <p className="beta-note">
          아래 네 기능은 아직 쓸 수 없어요. 출시되면 방법을 안내하고, 작업은 연결한 AI가 해요.
        </p>
        <ul className="beta-feature-grid">
          {V01_FEATURES.map((feature, index) => (
            <li key={feature.title} className="beta-feature-item">
              <p className="beta-num">{String(index + 1).padStart(2, '0')}</p>
              <h3 className="beta-h3">{feature.title}</h3>
              <p>{feature.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="how-title">
        <h2 id="how-title" className="beta-h2">
          이용 방법
        </h2>
        <p className="beta-note">연결 기능 준비 중 · 지원 AI 환경: Claude (연결 검증 예정)</p>
        <ol className="beta-steps">
          <li>
            <span className="beta-step-num">01</span>
            <h3 className="beta-h3">베타 신청</h3>
            <p>
              {applyOpen
                ? '지금 신청을 받고 있어요. 가입·로그인은 열리는 대로 안내드릴게요.'
                : '접수가 시작되면 신청할 수 있어요. 가입·로그인은 열리는 대로 안내드릴게요.'}
            </p>
          </li>
          <li>
            <span className="beta-step-num">02</span>
            <h3 className="beta-h3">AI 연결</h3>
            <p>
              평소 쓰는 AI에 Dev AI를 등록하고 허용해요. 연결 방법은 검증이 끝난 환경부터 안내해요.
            </p>
          </li>
          <li>
            <span className="beta-step-num">03</span>
            <h3 className="beta-h3">첫 요청</h3>
            <p>가이드의 요청 예시로 시작해요.</p>
          </li>
        </ol>
        <div className="beta-row">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            AI 연결 자세히 보기
          </Link>
        </div>
      </section>

      <section className="beta-section beta-dark-band" aria-labelledby="beta-title">
        <h2 id="beta-title" className="beta-h2">
          Open Beta는 개발자 중심이에요
        </h2>
        <div className="beta-row">
          <span className="beta-status beta-status-preparing">{applyStatusLabel}</span>
        </div>
        <p className="beta-lead">
          무료로 외부 개발자와 함께 연결 기능을 검증하는 단계예요.{' '}
          {!entryVisible
            ? '가입·로그인 기능은 열리는 대로 안내드릴게요.'
            : applyOpen
              ? '지금 신청을 받고 있어요. 가입·로그인 기능은 열리는 대로 안내드릴게요.'
              : '신청 접수가 열리면 안내드릴게요. 가입·로그인 기능도 열리는 대로 안내드릴게요.'}
        </p>
        {entryVisible ? (
          <p className="beta-note">
            {applyOpen
              ? '신청 화면에서 신청 내용을 확인하고 동의한 뒤 제출해요.'
              : '신청 접수는 아직 열리지 않았어요. 신청 화면에서 상태를 안내해요.'}
          </p>
        ) : null}
        {entryVisible ? (
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-lime" to={BETA_ROUTE_PATHS.beta}>
              {applyLabel}
            </Link>
          </div>
        ) : null}
      </section>

      <section className="beta-section" aria-labelledby="support-title">
        <h2 id="support-title" className="beta-h2">
          고객 지원
        </h2>
        <div className="beta-ways">
          <article className="beta-card">
            <h3 className="beta-h3">문의하기</h3>
            <p>서비스, 베타, 개인정보 관련 문의는 메일로 받아요.</p>
            <dl className="beta-kv">
              <dt>문의</dt>
              <dd>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</dd>
            </dl>
          </article>
          <article className="beta-card">
            <h3 className="beta-h3">개인정보 안내</h3>
            <p>정보를 받기 전에 처리 기준을 신청 화면의 “신청 안내와 개인정보”에 공개해요.</p>
            <Link className="beta-link" to={buildBetaNoticePath()}>
              개인정보 안내 보기
            </Link>
          </article>
        </div>
      </section>
    </>
  );
}
