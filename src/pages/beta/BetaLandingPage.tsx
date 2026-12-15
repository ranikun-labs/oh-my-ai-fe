import { Link } from 'react-router';

import {
  BETA_APPLICATION_AVAILABILITY,
  V01_FEATURE_AVAILABILITY,
  V01_FEATURE_AVAILABILITY_LABEL,
} from '@/constants/availability';
import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// Dev AI 공개 홈(`/`). 섹션 순서는 고정이다:
// 1 핵심 가치 → 2 업무 활용 예시 → 3 일반 사용자·개발자 진입 → 4 기능 4개 → 5 이용 방법 → 6 무료 Private Beta → 7 고객 지원.
// CTA는 라우트 상수로만 연결한다. 개인정보 안내는 같은 페이지 하단 안내(#notice-title)로 연결한다.
// 기능 4개는 아직 출시 전이라 모두 같은 무게의 'V0.1 출시 예정'으로 표시한다. '사용 가능'이라고 쓰지 않는다.

const V01_FEATURES = [
  {
    title: '문서 찾기',
    body: '업무에 필요한 문서와 가이드를 확인하고 안내해요.',
  },
  {
    title: '작업 경로',
    body: '어떤 방식으로 시작할지 확인하고 안내해요.',
  },
  {
    title: '절차',
    body: '진행 순서와 확인 항목을 안내해요.',
  },
  {
    title: '검수 확인',
    body: '결과가 정해진 형식을 갖췄는지 참고용으로 확인해요.',
  },
] as const;

const EXAMPLES = [
  {
    kicker: '회의 정리',
    title: '결정과 할 일만 남기기',
    request: '이 회의 내용을 결정 사항과 다음 할 일 중심으로 정리해 줘.',
  },
  {
    kicker: '문서 작성',
    title: '읽기 쉬운 한국어로',
    request: '이 보고서를 이해하기 쉬운 한국어로 정리해 줘.',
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
  const applyLabel = applyOpen ? '무료 베타 신청' : '신청 안내 보기';
  const applyStatusLabel = applyOpen ? '신청 접수 중' : '신청 접수 준비 중';

  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Private Beta · 개발자 대상</span>
          <h1 id="hero-title">AI와 일하는 방법을, 더 명확하게.</h1>
          <p className="beta-lead">
            Dev AI는 평소 쓰는 AI에 업무 지식, 진행 절차, 확인 기준을 연결하는 서비스예요.
          </p>
          <p className="beta-note">
            Dev AI는 업무 방법을 확인하고 안내하며, 실제 작업은 연결한 AI가 수행한다.
          </p>
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
              사용 가이드 보기
            </Link>
            <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.beta}>
              {applyLabel}
            </Link>
          </div>
          <p className="beta-status-line">
            <span className="beta-dot" aria-hidden="true" />
            <span>무료 Private Beta</span>
            <span>·</span>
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
            <p>보고서 정리, 업무 계획, 문서 작성에 쓸 요청 방법부터 안내해요.</p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.guide}>
              사용 가이드 보기
            </Link>
          </article>
          <article className="beta-card">
            <p className="beta-kicker">개발자</p>
            <h3 className="beta-h3">개발 업무를 체계적으로 하고 싶다면</h3>
            <p>설계, 구현, 테스트, 검수 순서에 맞춘 확인 항목을 안내해요.</p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.guide}>
              사용 가이드 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="features-title">
        <h2 id="features-title" className="beta-h2">
          핵심 기능 4가지
        </h2>
        <p className="beta-note">네 기능 모두 아직 사용할 수 없어요.</p>
        <ul className="beta-feature-grid">
          {V01_FEATURES.map((feature, index) => (
            <li key={feature.title} className="beta-card">
              <p className="beta-num">{String(index + 1).padStart(2, '0')}</p>
              <h3 className="beta-h3">{feature.title}</h3>
              <p>{feature.body}</p>
              <span className="beta-status beta-status-preparing">
                {V01_FEATURE_AVAILABILITY_LABEL[V01_FEATURE_AVAILABILITY]}
              </span>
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
            <h3 className="beta-h3">Dev AI 계정 만들기</h3>
            <p>Private Beta 초대를 받은 분부터 시작해요.</p>
          </li>
          <li>
            <span className="beta-step-num">02</span>
            <h3 className="beta-h3">사용하는 AI에 연결하기</h3>
            <p>연결 방법은 검증이 끝난 환경부터 안내해요.</p>
          </li>
          <li>
            <span className="beta-step-num">03</span>
            <h3 className="beta-h3">평소 말투로 요청하기</h3>
            <p>업무를 설명하면 필요한 방법과 절차를 안내해요.</p>
          </li>
        </ol>
        <div>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            연결 방법 자세히 보기
          </Link>
        </div>
      </section>

      <section className="beta-section beta-dark-band" aria-labelledby="beta-title">
        <h2 id="beta-title" className="beta-h2">
          Private Beta는 개발자 중심이에요
        </h2>
        <div className="beta-row">
          <span className="beta-status beta-status-preparing">{applyStatusLabel}</span>
        </div>
        <p className="beta-lead">
          무료로 소수의 외부 개발자와 함께 연결 기능을 검증하는 단계예요. 신청 접수가 열리면, 검토해
          승인된 분께 초대 링크를 보내드려요.
        </p>
        <p className="beta-note">
          {applyOpen
            ? '신청 화면에서 신청 내용을 확인하고 동의한 뒤 제출해요.'
            : '신청 접수는 아직 열리지 않았어요. 신청 화면에서 상태를 안내해요.'}
        </p>
        <div className="beta-ctas">
          <Link className="beta-btn beta-btn-lime" to={BETA_ROUTE_PATHS.beta}>
            {applyLabel}
          </Link>
        </div>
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
            <p>정보를 받기 전에 처리 기준을 페이지 하단 안내에 공개해요.</p>
            <a className="beta-link" href="#notice-title">
              개인정보 안내 보기
            </a>
          </article>
        </div>
      </section>
    </>
  );
}
