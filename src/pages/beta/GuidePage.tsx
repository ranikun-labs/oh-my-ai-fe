import { useEffect, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';

import { ClaudeConnectionInfo } from '@/components/beta/ClaudeConnectionInfo';

import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';

// `/guide` Dev AI 사용 가이드. 정적 콘텐츠만 쓴다(CMS·외부 문서 서버 없음).
// 목차 앵커는 아래 section id와 1:1이다. 기능은 아직 검증 전이라 모두 'V0.1 출시 예정'으로 표시한다.
// 개발자 절에만 MCP 용어를 쓴다. 일반 사용자 화면은 "AI 연결"로 말한다.
const TOC = [
  { id: 'start', label: '시작하기' },
  { id: 'general', label: '일반 사용자' },
  { id: 'developer', label: '개발자' },
  { id: 'features', label: '기능별 설명·요청 예시' },
  { id: 'connect-ai', label: 'AI별 연결' },
  { id: 'support', label: '지원 범위·오류 해결' },
  { id: 'privacy', label: '개인정보·고객 지원' },
] as const;

const FEATURES = [
  {
    title: '문서 찾기',
    body: 'Dev AI에 정리된 업무 가이드와 기준 문서를 찾아 안내해요.',
    example: '이 작업에 참고할 가이드를 찾아 줘.',
  },
  {
    title: '작업 경로',
    body: '어떤 방식으로 시작할지 확인하고 안내해요.',
    example: '이 일을 어떤 방식으로 시작하면 좋을지 알려 줘.',
  },
  {
    title: '절차',
    body: '진행 순서와 확인 항목을 안내해요.',
    example: '이 작업의 진행 순서와 확인 항목을 알려 줘.',
  },
  {
    title: '검수 확인',
    body: '결과가 정해진 형식을 갖췄는지 참고용으로 확인해요.',
    example: '이 결과가 정해진 형식을 갖췄는지 확인해 줘.',
  },
] as const;

const AI_TABS = [
  { id: 'claude', label: 'Claude' },
  { id: 'other', label: '기타 AI' },
] as const;

type AiTab = (typeof AI_TABS)[number]['id'];

export function GuidePage() {
  const [tab, setTab] = useState<AiTab>('claude');
  const [activeId, setActiveId] = useState<string>(TOC[0].id);
  const [tocOpen, setTocOpen] = useState(false);
  const [wide, setWide] = useState(false);

  // 900px 이상은 목차를 항상 펼친다(CSS 분기와 같은 기준).
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(min-width: 900px)');
    const sync = () => setWide(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // 현재 읽는 섹션: 화면 상단 30% 구간에 걸린 섹션을 목차 순서로 고른다.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = TOC.find((item) => visible.has(item.id));
        if (first) setActiveId(first.id);
      },
      { rootMargin: '0px 0px -70% 0px' },
    );
    for (const item of TOC) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // 탭은 화살표 키로도 옮길 수 있어야 한다(WAI-ARIA tabs 패턴).
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = AI_TABS.findIndex((item) => item.id === tab);
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const next = AI_TABS[(index + step + AI_TABS.length) % AI_TABS.length];
      setTab(next.id);
      document.getElementById(`guide-tab-${next.id}`)?.focus();
      event.preventDefault();
    }
  }

  return (
    <article className="beta-section" aria-labelledby="guide-title">
      <div className="beta-page-head">
        <p className="beta-eyebrow">사용 가이드</p>
        <h1 id="guide-title" className="beta-page-title">
          Dev AI와 일하는 방법
        </h1>
        <p className="beta-lead">
          Dev AI는 업무 방법을 안내하고, 실제 작업은 연결한 AI가 해요. 필요한 부분부터 읽어 보세요.
        </p>
      </div>

      <div className="beta-doc">
        <nav className="beta-toc" aria-label="가이드 목차">
          {/* 좁은 화면은 접을 수 있는 목차, 넓은 화면은 항상 펼친 문서형 목차(같은 너비·같은 행 높이). */}
          <details
            className="beta-toc-details"
            open={wide || tocOpen}
            onToggle={(event) => {
              if (!wide) setTocOpen(event.currentTarget.open);
            }}
          >
            <summary className="beta-toc-summary">목차</summary>
            <ul>
              {TOC.map((item) => {
                const current = activeId === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      aria-current={current ? 'location' : undefined}
                      onClick={() => {
                        if (!wide) setTocOpen(false);
                      }}
                    >
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </details>
        </nav>

        <div className="beta-doc-body">
          <section id="start" aria-labelledby="start-h" className="beta-panel">
            <h2 id="start-h" className="beta-h2">
              시작하기
            </h2>
            <p>
              Dev AI는 따로 여는 앱이 아니에요. 평소 쓰는 AI에 연결해 두면, 그 AI가 필요할 때 Dev
              AI에게 업무 방법을 물어보고 답을 참고해 일해요.
            </p>
            <p className="beta-scope">
              가입만으로는 아직 쓸 수 없어요. 이메일 인증을 마치고 운영자 승인을 받은 뒤 연결할 수
              있어요. Claude부터 지원하며 ChatGPT는 준비 중이에요.
            </p>
            <div className="beta-table-wrap">
              <table className="beta-table">
                <caption className="beta-sr-only">누가 무엇을 하는지</caption>
                <thead>
                  <tr>
                    <th scope="col">누가</th>
                    <th scope="col">하는 일</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Dev AI</th>
                    <td>업무 지식, 진행 순서, 확인 기준을 안내해요.</td>
                  </tr>
                  <tr>
                    <th scope="row">연결한 AI</th>
                    <td>안내를 참고해 문서 작성·정리·구현을 해요.</td>
                  </tr>
                  <tr>
                    <th scope="row">나</th>
                    <td>요청하고, 결과를 확인하고, 최종 판단을 해요.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ol className="connect-steps">
              <li>
                계정을 만들어요.{' '}
                <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                  계정 만들기 화면 보기
                </Link>
              </li>
              <li>이메일로 받은 인증번호를 입력해 인증을 마쳐요.</li>
              <li>
                로그인해요. 승인 전이면 아직 이용할 수 없다는 안내가 나와요.{' '}
                <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
                  로그인 화면 보기
                </Link>
              </li>
              <li>운영자가 승인할 때까지 기다려요.</li>
              <li>
                승인된 뒤 Claude에 커스텀 커넥터로 연결해요.{' '}
                <a className="beta-link" href="#connect-ai">
                  연결 방법 보기
                </a>
              </li>
              <li>아래 요청 예시로 첫 요청을 보내요.</li>
            </ol>
          </section>

          <section id="general" aria-labelledby="general-h" className="beta-panel">
            <h2 id="general-h" className="beta-h2">
              일반 사용자
            </h2>
            <p>
              설치나 코드는 필요 없어요. 지금 안내하는 범위는 보고서 정리, 한국어 다듬기, 회의 메모
              보고 정리예요. AI 설정에서 Dev AI를 한 번 연결하면, 평소처럼 대화하면서 요청하면 돼요.
            </p>
            <h3 className="beta-h3">이렇게 요청해 보세요</h3>
            <ol className="beta-list">
              <li>
                <strong>무엇을 원하는지 먼저 써요.</strong> “정리해 줘”보다 “결론부터 정리해 줘”가
                더 정확해요.
              </li>
              <li>
                <strong>자료를 함께 붙여요.</strong> 보고서 초안, 회의 메모처럼 AI가 볼 내용을 같이
                보내요.
              </li>
              <li>
                <strong>결과 형식을 정해요.</strong> 보고 형식, 목록처럼 원하는 모양을 말해요.
              </li>
              <li>
                <strong>결과를 직접 확인해요.</strong> 숫자·이름·날짜는 원본과 한 번 대조해요.
              </li>
            </ol>
            <h3 className="beta-h3">요청 예시</h3>
            <p className="beta-req">
              이 보고서를 결론과 핵심부터 정리해 줘. 근거와 남은 확인 사항은 아래에 나눠 줘.
            </p>
            <p className="beta-req">
              이 글을 처음 읽는 사람도 이해할 수 있는 한국어로 다듬어 줘. 전문 용어와 숫자는 그대로
              둬.
            </p>
            <p className="beta-req">
              이 회의 메모를 보고 형식에 맞춰 정리해 줘. 결론, 결정 사항, 다음 할 일 순서로 써 줘.
            </p>
            <p className="beta-callout">
              Dev AI는 방법을 안내해요. 문서를 고치거나 보내는 일은 연결한 AI와 내가 해요.
            </p>
          </section>

          <section id="developer" aria-labelledby="developer-h" className="beta-panel">
            <h2 id="developer-h" className="beta-h2">
              개발자
            </h2>
            <p>
              Dev AI는 Remote MCP 서버로 제공되고, 서버 이름은 “Dev AI”예요. Claude에 서버 주소와
              클라이언트 ID를 등록하고 OAuth로 허용하면, AI가 대화 중에 Dev AI 도구를 호출해 절차와
              확인 기준을 받아 와요.
            </p>
            <h3 className="beta-h3">1. Remote MCP 서버 등록</h3>
            <p>
              Claude의 커스텀 커넥터 추가 화면에 서버 주소와 클라이언트 ID를 함께 넣어요. 미리
              등록한 클라이언트만 받으므로 ID를 비우면 연결되지 않아요. 두 값은 아래 “AI별 연결”에
              있어요. 로컬 설치나 API 키는 필요 없어요.
            </p>
            <h3 className="beta-h3">2. OAuth 허용</h3>
            <p>
              등록하면 브라우저에 Dev AI 로그인과 권한 확인 화면이 열려요. 내용을 확인하고 허용하면
              클라이언트가 접근 토큰을 받아요. AI 클라이언트 설정에서 연결을 지울 수 있어요. Dev AI
              쪽 권한 해제는 준비 중이고, 상태는 “AI 연결” 화면에서 안내해요.
            </p>
            <h3 className="beta-h3">3. 도구 호출</h3>
            <p>
              요청하면 AI가 필요할 때 Dev AI 도구를 직접 골라 호출해요. 호출 전에 클라이언트가 실행
              허락을 물으면 확인 후 허용해요. 도구는 안내만 돌려주고, 코드 수정·명령 실행은 연결한
              AI가 해요.
            </p>
            <h3 className="beta-h3">요청 예시</h3>
            <p className="beta-req">이 기능을 구현하기 전에 확인할 개발 절차를 알려 줘.</p>
            <p className="beta-req">
              이 변경을 설계, 구현, 테스트, 검수 순서로 나누고 단계마다 확인 항목을 붙여 줘.
            </p>
            <p className="beta-req">이 PR 설명이 정해진 형식을 갖췄는지 확인할 항목을 알려 줘.</p>
            <p className="beta-callout">
              네 기능은 V0.1 출시 예정이에요. 운영자 승인 전에는 연결할 수 없고, 연결 방법만 미리 볼
              수 있어요.
            </p>
          </section>

          <section id="features" aria-labelledby="features-h" className="beta-panel">
            <h2 id="features-h" className="beta-h2">
              기능별 설명·요청 예시 <span className="beta-badge">V0.1 출시 예정</span>
            </h2>
            <p className="beta-note">
              아래 기능은 아직 쓸 수 없어요. 예시는 출시 후 쓸 수 있는 요청 문장이에요.
            </p>
            <ul className="beta-feature-list">
              {FEATURES.map((feature) => (
                <li key={feature.title} className="beta-feature-row">
                  <div>
                    <h3 className="beta-h3">{feature.title}</h3>
                    <p>{feature.body}</p>
                    <p className="beta-req">{feature.example}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section id="connect-ai" aria-labelledby="connect-ai-h" className="beta-panel">
            <h2 id="connect-ai-h" className="beta-h2">
              AI별 연결
            </h2>
            <div role="tablist" aria-label="AI 선택" className="beta-tabs">
              {AI_TABS.map((item) => {
                const selected = tab === item.id;
                return (
                  <button
                    key={item.id}
                    id={`guide-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`guide-panel-${item.id}`}
                    tabIndex={selected ? 0 : -1}
                    className="beta-tab"
                    onClick={() => setTab(item.id)}
                    onKeyDown={onTabKeyDown}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            {/* 두 패널은 항상 DOM에 두고 선택되지 않은 쪽만 hidden으로 숨긴다. aria-controls가 늘 존재하는 요소를 가리키게 하기 위해서다. */}
            <div
              role="tabpanel"
              id="guide-panel-claude"
              aria-labelledby="guide-tab-claude"
              hidden={tab !== 'claude'}
            >
              <ol className="connect-steps">
                <li>운영자 승인이 끝난 계정인지 확인해요.</li>
                <li>Claude 설정의 커넥터에서 커스텀 커넥터 추가를 열어요.</li>
                <li>이름에 “Dev AI”를, 서버 주소 칸에 아래 서버 주소를 넣어요.</li>
                <li>
                  고급 설정을 열어 OAuth 클라이언트 ID 칸에 아래 클라이언트 ID를 넣어요. 클라이언트
                  비밀번호(Client Secret) 칸은 비워 둬요.
                </li>
                <li>추가한 뒤 연결을 누르고, Dev AI 로그인과 권한 확인 화면에서 허용해요.</li>
                <li>새 대화에서 요청 예시를 보내 Dev AI 도구가 호출되는지 직접 확인해요.</li>
              </ol>
              <ClaudeConnectionInfo />
              <p className="beta-note">
                서버 주소와 클라이언트 ID를 둘 다 넣어야 연결돼요. Claude 화면의 메뉴 이름은 조금
                다를 수 있어요.
              </p>
            </div>
            <div
              role="tabpanel"
              id="guide-panel-other"
              aria-labelledby="guide-tab-other"
              hidden={tab !== 'other'}
            >
              <p>Claude부터 지원하며 ChatGPT는 준비 중이에요. 준비되면 이곳에 단계를 추가해요.</p>
            </div>
          </section>

          <section id="support" aria-labelledby="support-h" className="beta-panel">
            <h2 id="support-h" className="beta-h2">
              지원 범위·오류 해결
            </h2>
            <dl className="beta-faq">
              <dt>Dev AI가 작업을 해 주나요?</dt>
              <dd>아니요. Dev AI는 방법을 안내하고, 작업은 연결한 AI가 해요.</dd>
              <dt>가입했는데 연결이 안 돼요.</dt>
              <dd>
                이메일 인증과 운영자 승인이 모두 끝나야 해요. 승인됐다면 서버 주소와 클라이언트 ID를
                둘 다 넣었는지 확인해 주세요.
              </dd>
              <dt>권한 확인 화면이 열리지 않아요.</dt>
              <dd>브라우저 팝업 차단을 풀고 다시 등록해 주세요.</dd>
              <dt>권한을 다시 허용했는데 연결이 안 돼요.</dt>
              <dd>AI 설정에서 Dev AI 연결을 한 번 더 눌러 주세요.</dd>
              <dt>AI가 Dev AI를 쓰지 않아요.</dt>
              <dd>
                클라이언트 설정에서 연결이 켜져 있는지 확인하고, 요청에 “Dev AI로 확인해 줘”를 붙여
                보세요.
              </dd>
              <dt>기능이 동작하지 않아요.</dt>
              <dd>네 기능은 V0.1 출시 예정이라 아직 쓸 수 없어요.</dd>
            </dl>
            <p className="beta-note">
              서버가 잠들어 있으면 깨어나는 데 약 2분 걸려요. 연결 해제 안내는{' '}
              <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
                AI 연결 화면
              </Link>
              에서 확인해요.
            </p>
          </section>

          <section id="privacy" aria-labelledby="privacy-h" className="beta-panel">
            <h2 id="privacy-h" className="beta-h2">
              개인정보·고객 지원
            </h2>
            <p>
              신청할 때 받는 정보와 보관 기간은 신청 화면의 “신청 안내와 개인정보”에서 먼저 확인할
              수 있어요. 보관 기간은 최대 기간이에요.
            </p>
            <p>문의 주소: {PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</p>
            <p>{PRIVACY_NOTICE.deletionProcessingText}</p>
            <div className="beta-row">
              <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.beta}>
                베타 신청 안내
              </Link>
            </div>
          </section>
        </div>
      </div>
    </article>
  );
}
