import { Fragment } from 'react';
import { Link } from 'react-router';

import { V01_FEATURE_AVAILABILITY } from '@/constants/availability';
import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { HOME_CONNECTION_COPY, homeSignupMethod } from '@/constants/home-copy';
import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { SERVICE_OPEN } from '@/constants/service-open';
import { useHomeSession } from '@/components/beta/home-session-context';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';

// Dev AI 공개 홈(`/`). Owner가 채택한 h2 디자인이다(RPL-519). 섹션 순서는 고정이다:
// 1 첫 화면 → 2 활용 사례 → 3 더 깊게 → 4 시작 방법 → 5 앞으로의 방향 → 6 궁금한 점.
// 연결 시험 결과에 따라 달라지는 문구는 constants/home-copy.ts에서 읽는다.
// 요청 문장은 서버의 절차 연결 규칙에서 실제로 이어지는 것만 둔다(2026-12-22 확인).

const MOMENTS = [
  {
    title: ['글이 어려워', '잘 읽히지 않을 때'],
    request: ['“이 내용을 쉽게 풀어 줘.”'],
    gain: '결론부터 쉬운 말로 읽습니다.',
  },
  {
    title: ['결정하기 전,', '마음에 걸릴 때'],
    request: ['“이 결정에 문제가 있는지', '봐 줘.”'],
    gain: '놓친 위험이나 더 단순한 방법이 보일 수 있습니다.',
  },
  {
    title: ['끝낸 일을', '알려야 할 때'],
    request: ['“오늘 한 일을', '이해하기 쉽게 정리해 줘.”'],
    gain: '끝난 일과 아직 남은 일을 나눠 봅니다.',
  },
] as const;

// 연결 시험 전에도 예시와 실제 웹 동작을 구분한다. 자동 저장은 안내하지 않는다.
const MARKET_STEPS = [
  {
    title: '계획 초안',
    detail: '토요일 오전 10시, 동네 공원에서 열두 팀이 돗자리를 펴요. 안내문은 금요일에 올려요.',
  },
  {
    title: '비가 오면요?',
    detail:
      '장소와 시간은 분명하지만 비가 올 때의 계획이 빠졌어요. 전날에 알리면 준비할 시간도 짧아요.',
  },
  {
    title: '고친 계획',
    detail: '비가 오면 다음 주 토요일로 미뤄요. 수요일에 안내문을 올리고 바뀔 날짜도 함께 적어요.',
  },
  {
    title: '내년 봄에 다시 꺼내기',
    detail:
      '문서 허브에서 봄 벼룩시장 계획을 다시 열어 보세요. 작년 안내문을 복사해 올해 날짜와 장소를 바꾸면 돼요.',
  },
] as const;

// 묶음 단위로만 줄이 바뀌게 한다. 묶음 사이의 공백은 화면 낭독과 복사에서 낱말이 붙지 않게 남긴다.
function Phrases({ parts }: { parts: readonly string[] }) {
  return parts.map((part, index) => (
    <Fragment key={part}>
      {index > 0 ? ' ' : null}
      <span className="home-phrase">{part}</span>
    </Fragment>
  ));
}

export function BetaLandingPage() {
  // 가입이 열린 빌드에서만 가입으로 연결하고, 아니면 준비 중만 알린다.
  const signupReady = SERVICE_OPEN;
  const session = useHomeSession();
  const copy = HOME_CONNECTION_COPY[V01_FEATURE_AVAILABILITY];

  return (
    <>
      <section className="home-hero" aria-labelledby="hero-title">
        <div className="home-wrap">
          <h1 id="hero-title" className="home-title" lang="en">
            <Phrases parts={['Make more', 'of AI.']} />
          </h1>
        </div>
        <div className="home-stage">
          <div className="home-copy">
            <p className="home-sub">
              <Phrases parts={['AI를 더 잘', '쓰는 방법.']} />
            </p>
            <p className="home-desc">
              <Phrases
                parts={[
                  '지금 쓰는 AI에 전문성을 더하세요.',
                  '무엇을 물어야 할지 몰라도,',
                  '놓치기 쉬운 것까지 AI가 살피도록 돕습니다.',
                ]}
              />
            </p>
            {session?.status === 'checking' ? (
              <span className="beta-btn home-cta" role="status">
                확인 중
              </span>
            ) : session?.status === 'error' ? (
              <>
                <Link className="beta-btn beta-btn-primary home-cta" to={BETA_ROUTE_PATHS.login}>
                  로그인하기
                </Link>
                <p>로그인 상태를 확인하지 못했어요. 로그인하거나 다시 확인해 주세요.</p>
                <button type="button" onClick={session.retry}>
                  다시 확인
                </button>
              </>
            ) : (
              <Link
                className="beta-btn beta-btn-primary home-cta"
                to={
                  session?.status === 'signed_in'
                    ? DOCUMENT_HUB_PATHS.home
                    : signupReady
                      ? BETA_ROUTE_PATHS.signup
                      : BETA_ROUTE_PATHS.guide
                }
              >
                {session?.status === 'signed_in'
                  ? '문서 허브 열기'
                  : signupReady
                    ? '무료로 시작하기'
                    : '사용 가이드 보기'}
              </Link>
            )}
            <p className="home-small home-hero-note">
              <Phrases
                parts={signupReady ? copy.heroNote.signupOpen : copy.heroNote.signupClosed}
              />
            </p>
          </div>
          <div className="home-bubbles">
            <div className="home-bubble-3">
              <div className="home-bubble-2">
                <p className="home-bubble-1">
                  <Phrases parts={['“이 계획에 빠진 위험이', '있는지 검토해 줘.”']} />
                </p>
                <p className="home-bubble-2-text">빠진 것을 먼저 짚고,</p>
              </div>
              <p className="home-bubble-3-text">
                <Phrases parts={['고칠 방법까지.']} />
              </p>
            </div>
            <p className="home-small home-bubbles-label">
              <Phrases parts={['예시: Dev AI가 AI에 알려 주는 것.', '실제 답변은 아닙니다.']} />
            </p>
          </div>
        </div>
      </section>

      <section className="home-wrap home-section" aria-labelledby="moments-title">
        <h2 id="moments-title" className="home-h2">
          {copy.momentsTitle}
        </h2>
        <ul className="home-moments">
          {MOMENTS.map((moment) => (
            <li key={moment.gain}>
              <h3 className="home-moment-title">
                <Phrases parts={moment.title} />
              </h3>
              <div>
                <p className="home-moment-request">
                  <Phrases parts={moment.request} />
                </p>
                <p className="home-moment-gain">{moment.gain}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-wrap home-section" aria-labelledby="deeper-title">
        <h2 id="deeper-title" className="home-h2-big">
          <Phrases parts={['계획을 읽고,', '다시 쓰기까지.']} />
        </h2>
        <p className="home-lead">봄 벼룩시장 계획 · 가상의 예시</p>
        <ol className="home-story" role="list">
          {MARKET_STEPS.slice(0, DOCUMENT_HUB_OPEN ? 4 : 3).map((step) => (
            <li key={step.title}>
              <h3 className="home-stair-title">{step.title}</h3>
              <p>{step.detail}</p>
              {step === MARKET_STEPS[2] && DOCUMENT_HUB_OPEN ? (
                <p className="home-story-save">
                  AI 답변을 복사해 웹 문서 허브의 새 문서에 붙여 넣고 직접 저장하세요.
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      </section>

      <section className="home-wrap home-start" aria-labelledby="start-title">
        <h2 id="start-title" className="home-start-title">
          시작 방법
        </h2>
        <ol className="home-start-steps">
          <li>
            <h3 className="home-start-step">
              {session && session.status !== 'guest' ? (
                session.status === 'signed_in' ? (
                  <Link to={DOCUMENT_HUB_PATHS.home}>문서 허브 열기</Link>
                ) : session.status === 'error' ? (
                  <Link to={BETA_ROUTE_PATHS.login}>로그인하기</Link>
                ) : (
                  '확인 중'
                )
              ) : signupReady ? (
                <Link to={BETA_ROUTE_PATHS.signup}>가입하기</Link>
              ) : (
                '가입 준비 중'
              )}
            </h3>
            {signupReady && (!session || session.status === 'guest') ? (
              <p className="home-start-text">{homeSignupMethod(googleLoginAvailable())}</p>
            ) : null}
          </li>
          <li>
            <h3 className="home-start-step">
              <Link to={BETA_ROUTE_PATHS.connect}>Claude에 연결하기</Link>
            </h3>
            <p className="home-start-text">설정에서 한 번, 설치 없이</p>
          </li>
          <li>
            <h3 className="home-start-step">
              <Link to={BETA_ROUTE_PATHS.guide}>말 걸기</Link>
            </h3>
            {/* 서버의 연결 규칙은 정해진 낱말이 있어야 이어진다. 아무 말이나 된다고 쓰지 않는다. */}
            <p className="home-start-text">가이드의 요청 예시로</p>
          </li>
        </ol>
      </section>

      <section className="home-future" aria-labelledby="future-title">
        <div className="home-wrap">
          <h2 id="future-title" className="home-future-title">
            앞으로의 방향
          </h2>
          <p className="home-vision">
            <Phrases
              parts={[
                '어떤 AI로 바꾸더라도,',
                '그동안 쌓은 지식과 경험을',
                '그대로 이어 쓸 수 있게 하려 합니다.',
              ]}
            />
          </p>
          <p className="home-future-note">지금은 제공하지 않습니다.</p>
        </div>
      </section>

      <section className="home-wrap home-faq" aria-labelledby="faq-title">
        <h2 id="faq-title" className="home-h2">
          궁금한 점
        </h2>
        <dl className="home-faq-list">
          <div>
            <dt>그냥 AI에 시키면 되지 않나요?</dt>
            <dd>
              <Phrases parts={copy.faqPlainAi} />
            </dd>
          </div>
          <div>
            <dt>대화할 때마다 작동하나요?</dt>
            <dd>
              <Phrases parts={copy.faqWhenUsed} />
            </dd>
          </div>
          <div>
            <dt>결과를 그대로 써도 되나요?</dt>
            <dd>
              <Phrases
                parts={['글과 코드는 연결한 AI가 씁니다.', '사실과 숫자는 직접 확인해 주세요.']}
              />
            </dd>
          </div>
        </dl>
      </section>
    </>
  );
}
