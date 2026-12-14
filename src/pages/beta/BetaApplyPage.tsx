import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY, LOCAL_HARNESS_DOCS_URL } from '@/constants/availability';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { MAIL_PURPOSE_TEXT } from '@/constants/public-notice';

// `/beta` 무료 베타 신청 화면. 신청 API가 없으므로 입력 필드와 제출 버튼을 모두 비활성으로 둔다.
// 제출 핸들러는 일부러 두지 않는다. 가짜 성공 응답이나 저장을 만들지 않는다(RPL-464). 후보, 미승인.
export function BetaApplyPage() {
  // 신청 API를 연결하기 전까지 항상 비활성이다. 연결 시 제출 핸들러와 함께 이 블록을 바꾼다.
  const preparing = BETA_APPLICATION_AVAILABILITY === 'preparing';
  return (
    <div className="beta-section">
      <JourneyStepper current={2} />
      <section aria-labelledby="apply-title" className="beta-panel">
        <p className="beta-state">
          <strong>현재 상태: 신청 접수 준비 중</strong>
          다음 행동: 접수가 열리면 이 화면에서 신청해요. 지금 할 수 있는 일은 Local Harness
          시작이에요.
        </p>
        <span className="beta-pill">무료 Private Beta</span>
        <h1 id="apply-title" className="beta-h2">
          무료 베타 신청
        </h1>
        {preparing ? (
          <p className="beta-lead" role="status">
            신청 접수 준비 중이에요. 열리면 이 페이지에서 신청할 수 있어요. 지금은 입력 내용을 받지
            않아서 저장되지 않아요.
          </p>
        ) : null}

        <form
          className="beta-form"
          aria-label="무료 베타 신청 양식"
          noValidate
          onSubmit={(event) => event.preventDefault()}
        >
          <div className="beta-field">
            <label htmlFor="apply-email" className="beta-label">
              이메일
            </label>
            <input
              id="apply-email"
              name="email"
              type="email"
              className="beta-input"
              autoComplete="email"
              placeholder="name@example.com"
              disabled={preparing}
            />
          </div>
          <div className="beta-field">
            <label htmlFor="apply-name" className="beta-label">
              이름
            </label>
            <input
              id="apply-name"
              name="name"
              type="text"
              className="beta-input"
              autoComplete="name"
              disabled={preparing}
            />
          </div>
          <div className="beta-field">
            <label htmlFor="apply-purpose" className="beta-label">
              사용 목적
            </label>
            <textarea
              id="apply-purpose"
              name="purpose"
              className="beta-input"
              rows={4}
              disabled={preparing}
            />
          </div>
          <button type="submit" className="beta-btn beta-btn-primary" disabled>
            신청 준비 중
          </button>
        </form>
        <p className="beta-note">{MAIL_PURPOSE_TEXT}</p>
        <p className="beta-note">신청 후 결과는 결과 안내 화면에서 확인하는 방법을 볼 수 있어요.</p>
        <Link className="beta-link" to={BETA_ROUTE_PATHS.betaResult}>
          신청 결과 안내 보기
        </Link>
      </section>

      <section aria-labelledby="start-title" className="beta-panel">
        <h2 id="start-title" className="beta-h3">
          지금 바로 시작할 수 있어요
        </h2>
        <p>Local Harness는 지금 무료로 설치해 쓸 수 있어요.</p>
        <div className="beta-row">
          <a
            className="beta-btn beta-btn-primary"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Local Harness 먼저 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            MCP 연결 안내 보기
          </Link>
        </div>
      </section>
    </div>
  );
}
