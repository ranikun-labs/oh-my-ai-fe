import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY } from '@/constants/availability';
import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// Dev AI 공개 랜딩(`/`). 제품 자체를 소개하며, 저장소·설치 안내로 보내지 않는다.
// 섹션 순서는 고정이다: Hero → 현재 상태 → V0.1 출시 예정 기능 → Private Beta → Footer.
// 기능은 아직 E2E 검증 전이므로 모두 '출시 예정'으로 표시한다. '사용 가능'이라고 쓰지 않는다.
const V01_FEATURES = [
  {
    title: '문서와 기존 결정 찾기',
    body: '지난 설계와 결정을 찾아 다음 작업에서 같은 설명을 반복하지 않게 해요.',
  },
  {
    title: '작업 경로 안내',
    body: '지금 작업을 어디서부터 시작하면 좋을지 프로젝트 맥락에 맞춰 알려줘요.',
  },
  {
    title: '절차 안내',
    body: '배포나 개발처럼 순서가 중요한 작업을 정해진 절차대로 안내해요.',
  },
  {
    title: '검수 항목 확인',
    body: '변경을 내기 전에 빠뜨리기 쉬운 검수 항목을 확인해요.',
  },
] as const;

export function BetaLandingPage() {
  // 신청 API가 켜지기 전에는 신청 버튼을 가짜 성공으로 보여주지 않는다. 대신 상태와 안내 화면으로 보낸다.
  const applyOpen = BETA_APPLICATION_AVAILABILITY === 'available';
  return (
    <>
      <section className="beta-hero" aria-labelledby="hero-title">
        <div className="beta-hero-text">
          <span className="beta-pill">무료 Private Beta · 개발자 대상</span>
          <h1 id="hero-title">Dev AI</h1>
          <p className="beta-lead">
            프로젝트 맥락과 작업 절차를 기억하는 AI 업무 도구예요. Claude에 연결하면 평소 말투로
            업무를 이어서 맡길 수 있도록 준비하고 있어요.
          </p>
          <div className="beta-ctas">
            <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
              {applyOpen ? '무료 베타 신청' : '신청 안내 보기'}
            </Link>
            <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.guide}>
              사용 가이드 보기
            </Link>
          </div>
        </div>
        <ul className="beta-hero-aside" aria-label="현재 상태 요약">
          <li className="beta-card beta-card-violet">
            <p className="beta-note">Claude 연결</p>
            <p>Remote MCP: 설치 없이 Claude에서 Dev AI 도구를 연결하는 방식이에요.</p>
            <span className="beta-status beta-status-preparing">V0.1 출시 예정</span>
          </li>
          <li className="beta-card">
            <p className="beta-note">무료 Beta</p>
            <p>초대받은 개발자만 쓰는 무료 Private Beta예요.</p>
            <span className="beta-status beta-status-preparing">
              {applyOpen ? '신청 접수 중' : '신청 접수 준비 중'}
            </span>
          </li>
        </ul>
      </section>

      <section className="beta-section" aria-labelledby="now-title">
        <h2 id="now-title" className="beta-h2">
          지금 상태
        </h2>
        <div className="beta-ways">
          <article className="beta-card" aria-labelledby="way-apply">
            <div className="beta-row">
              <h3 id="way-apply" className="beta-h3">
                무료 베타 신청
              </h3>
              <span className="beta-status beta-status-preparing">
                {applyOpen ? '신청 접수 중' : '준비 중'}
              </span>
            </div>
            <p>
              {applyOpen
                ? '신청 화면에서 이메일과 이름을 입력해 신청할 수 있어요.'
                : '신청 접수는 아직 열리지 않았어요. 열리면 신청 화면에서 신청할 수 있어요.'}
            </p>
          </article>
          <article className="beta-card" aria-labelledby="way-login">
            <div className="beta-row">
              <h3 id="way-login" className="beta-h3">
                가입·로그인
              </h3>
              <span className="beta-status beta-status-preparing">준비 중</span>
            </div>
            <p>초대를 받으면 가입 화면으로 이어져요. 로그인 연결은 아직 준비 중이에요.</p>
          </article>
          <article className="beta-card beta-card-violet" aria-labelledby="way-remote">
            <div className="beta-row">
              <h3 id="way-remote" className="beta-h3">
                Remote MCP 연결
              </h3>
              <span className="beta-status beta-status-preparing">V0.1 출시 예정</span>
            </div>
            <p>
              Claude의 원격 MCP 서버로 Dev AI를 연결하는 방식이에요. 연결 기능은 아직 검증 전이에요.
            </p>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
              연결 안내 보기
            </Link>
          </article>
        </div>
      </section>

      <section className="beta-section" aria-labelledby="value-title">
        <h2 id="value-title" className="beta-h2">
          Claude에서 프로젝트 맥락을 이어서 쓰도록
        </h2>
        <p className="beta-note">
          아래 기능은 V0.1 출시 예정 범위예요. 아직 실제 사용 검증 전이에요.
        </p>
        <ul className="beta-feature-list">
          {V01_FEATURES.map((feature) => (
            <li key={feature.title} className="beta-feature-row">
              <div>
                <h3 className="beta-h3">{feature.title}</h3>
                <p>{feature.body}</p>
              </div>
              <span className="beta-status beta-status-preparing">출시 예정</span>
            </li>
          ))}
        </ul>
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
        <p className="beta-note">
          {applyOpen
            ? '신청 화면에서 신청 내용을 확인하고 동의한 뒤 제출해요.'
            : '신청 접수는 아직 준비 중이에요. 신청 화면에서 상태를 안내해요.'}
        </p>
        <div className="beta-ctas">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
            {applyOpen ? '무료 베타 신청' : '신청 안내 보기'}
          </Link>
        </div>
      </section>

      <section className="beta-section" aria-label="랜딩 하단 안내">
        <p className="beta-note">Dev AI</p>
        <dl className="beta-kv">
          <dt>사용 가이드</dt>
          <dd>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.guide}>
              가입부터 연결까지 보기
            </Link>
          </dd>
          <dt>문의</dt>
          <dd>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</dd>
        </dl>
      </section>
    </>
  );
}
