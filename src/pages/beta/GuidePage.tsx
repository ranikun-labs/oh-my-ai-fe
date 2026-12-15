import { Link } from 'react-router';

import { PENDING_LABEL, PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';

// `/guide` Dev AI 사용 가이드. 정적 콘텐츠만 쓴다(CMS·외부 문서 서버 없음).
// 기능은 아직 실제로 검증되지 않았으므로 모든 기능 설명은 '출시 예정' 기준이다. '사용 가능'이라고 쓰지 않는다.
// 토큰·개인정보 입력이 없어 프리렌더 대상이다(src/prerender/manifest.ts).
const V01_FEATURES = [
  {
    title: '문서와 기존 결정 찾기',
    example: '지난번에 정한 결제 설계 결정 찾아 줘',
  },
  {
    title: '작업 경로 안내',
    example: '이 기능 작업을 어디서부터 시작하면 좋을지 알려 줘',
  },
  {
    title: '절차 안내',
    example: '배포 전에 확인할 절차를 순서대로 알려 줘',
  },
  {
    title: '검수 항목 확인',
    example: '이번 변경에서 빠뜨리면 안 되는 검수 항목을 확인해 줘',
  },
] as const;

export function GuidePage() {
  return (
    <article className="beta-section" aria-labelledby="guide-title">
      <span className="beta-pill">사용 가이드</span>
      <h1 id="guide-title" className="beta-h2">
        Dev AI 사용 가이드
      </h1>

      <section aria-labelledby="guide-intro" className="beta-panel">
        <h2 id="guide-intro" className="beta-h3">
          Dev AI는 무엇인가요
        </h2>
        <p>
          Dev AI는 프로젝트의 맥락과 작업 절차를 기억해, Claude에서 자연어로 요청하면 업무를 이어서
          도와주는 서비스예요. Claude에 원격 MCP 서버로 연결해 쓰는 방식이에요.
        </p>
        <p className="beta-note">
          현재 상태: 무료 Private Beta 신청·가입·MCP 연결은 아직 열리지 않았어요(준비 중).
        </p>
      </section>

      <section aria-labelledby="guide-beta" className="beta-panel">
        <h2 id="guide-beta" className="beta-h3">
          무료 Beta 신청과 승인 절차
        </h2>
        <ol>
          <li>신청 접수가 열리면 신청 화면에서 이메일과 이름을 입력하고 동의해요.</li>
          <li>운영자가 신청 내용을 검토해요.</li>
          <li>승인된 분께 초대 링크를 메일로 보내요.</li>
        </ol>
        <p className="beta-note">
          신청 접수는 아직 준비 중이라 지금은 신청 내용을 받지 않아요.{' '}
          <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
            신청 안내 보기
          </Link>
        </p>
      </section>

      <section aria-labelledby="guide-account" className="beta-panel">
        <h2 id="guide-account" className="beta-h3">
          가입과 로그인
        </h2>
        <p>
          초대 링크를 열면 가입 화면으로 이어져요. 가입과 로그인은 공용 계정 서비스에서 처리해요.
          로그인 연결은 아직 준비 중이에요.
        </p>
      </section>

      <section aria-labelledby="guide-mcp" className="beta-panel">
        <h2 id="guide-mcp" className="beta-h3">
          MCP 연결과 서버 주소 복사
        </h2>
        <ol>
          <li>서버 등록: Claude의 원격 MCP 서버 설정에 Dev AI 서버 주소를 등록해요.</li>
          <li>권한 허용: 허용 범위를 확인하고 허용해요.</li>
          <li>첫 호출 확인: Claude 대화에서 도구가 한 번 호출되면 연결이 끝난 것으로 봐요.</li>
        </ol>
        <p>등록만으로는 연결 완료가 아니에요. 첫 호출이 확인돼야 연결이 끝나요.</p>
        <p className="beta-note">
          지금은 서버 주소를 복사할 수 없어요(준비 중).{' '}
          <Link className="beta-link" to={buildConnectSectionPath('availability')}>
            연결 준비 상태 보기
          </Link>
        </p>
      </section>

      <section aria-labelledby="guide-claude" className="beta-panel">
        <h2 id="guide-claude" className="beta-h3">
          Claude에서 자연어로 쓰는 법
        </h2>
        <p>
          연결이 끝나면 Claude 대화창에 필요한 일을 평소 말투로 적으면 돼요. 아래는 출시 후 요청
          예시예요.
        </p>
        <ul>
          <li>“이 프로젝트에서 지난번에 정한 인증 방식 찾아 줘”</li>
          <li>“이번 작업은 어떤 순서로 진행하면 좋을까?”</li>
        </ul>
      </section>

      <section aria-labelledby="guide-features" className="beta-panel">
        <h2 id="guide-features" className="beta-h3">
          V0.1 기능과 예시 (출시 예정)
        </h2>
        <ul className="beta-feature-list">
          {V01_FEATURES.map((feature) => (
            <li key={feature.title} className="beta-feature-row">
              <div>
                <h3 className="beta-h3">{feature.title}</h3>
                <p>예시: {feature.example}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="beta-note">
          위 기능은 V0.1 출시 예정 범위예요. 아직 실제 사용 검증 전이에요.
        </p>
      </section>

      <section aria-labelledby="guide-trouble" className="beta-panel">
        <h2 id="guide-trouble" className="beta-h3">
          연결 해제와 오류 해결
        </h2>
        <dl className="beta-kv">
          <dt>Claude에서 제거</dt>
          <dd>
            Claude의 원격 MCP 서버 설정에서 Dev AI를 지우면 Claude가 더 이상 Dev AI 도구를 호출하지
            않아요.
          </dd>
          <dt>Dev AI 권한 폐기</dt>
          <dd>
            Dev AI 서버에서 허용한 권한을 폐기하는 절차는 로그인 연결이 열린 뒤 제공돼요(준비 중).
            해제 안내는{' '}
            <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
              연결 해제 안내 보기
            </Link>
            에서 확인해요.
          </dd>
          <dt>서버가 준비 중일 때</dt>
          <dd>서버가 잠들어 있으면 깨어나는 데 약 2분 걸려요. 잠시 뒤 다시 시도해 주세요.</dd>
          <dt>연결이 끊겼을 때</dt>
          <dd>Claude에 서버 주소를 다시 등록해 주세요(재연결).</dd>
        </dl>
      </section>

      <section aria-labelledby="guide-support" className="beta-panel">
        <h2 id="guide-support" className="beta-h3">
          개인정보와 고객 지원
        </h2>
        <p>
          신청 때 받는 정보와 보관 기간은 화면 하단의 “신청 안내와 개인정보”에서 확인할 수 있어요.
          보관 기간은 최대 기간이에요.
        </p>
        <p>문의 주소: {PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</p>
        <p>삭제 요청은 접수 후 {PRIVACY_NOTICE.deletionProcessingDays}일 이내에 처리해요.</p>
      </section>
    </article>
  );
}
