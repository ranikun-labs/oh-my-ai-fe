import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY, LOCAL_HARNESS_DOCS_URL } from '@/constants/availability';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { betaApi } from '@/lib/beta-api';
import type { ApplyResult } from '@/lib/beta-api/client';
import {
  APPLY_FIELDS,
  CONSENT_TEXT,
  MAIL_PURPOSE_TEXT,
  PRIVACY_NOTICE,
} from '@/constants/public-notice';

// `/beta` 무료 베타 신청 화면. 신청 API가 없으므로 입력 필드와 제출 버튼을 모두 비활성으로 둔다.
// 제출 핸들러는 일부러 두지 않는다. 가짜 성공 응답이나 저장을 만들지 않는다(RPL-464). 후보, 미승인.
export function BetaApplyPage() {
  // 신청 API를 연결하기 전까지 항상 비활성이다. 연결 시 제출 핸들러와 함께 이 블록을 바꾼다.
  const preparing = BETA_APPLICATION_AVAILABILITY === 'preparing';
  // 필수 동의 체크박스. 기본값은 해제이며, 동의하지 않으면 제출 버튼을 켜지 않는다.
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  // 제출 결과는 서버 응답만 반영한다. received일 때만 접수로 보여 준다.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preparing || !consent) return;
    const data = new FormData(event.currentTarget);
    const next = await betaApi.submitApply({
      email: String(data.get('email') ?? ''),
      name: String(data.get('name') ?? ''),
      introduction: String(data.get('introduction') ?? ''),
      consent,
    });
    setResult(next);
  }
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
          onSubmit={handleSubmit}
        >
          {APPLY_FIELDS.map((field) => (
            <div className="beta-field" key={field.id}>
              <div className="beta-row">
                <label htmlFor={`apply-${field.id}`} className="beta-label">
                  {field.label}
                </label>
                <span className="beta-note">{field.required ? '필수' : '선택'}</span>
              </div>
              {field.inputType === 'textarea' ? (
                <textarea
                  id={`apply-${field.id}`}
                  name={field.id}
                  className="beta-input"
                  rows={4}
                  disabled={preparing}
                />
              ) : (
                <input
                  id={`apply-${field.id}`}
                  name={field.id}
                  type={field.inputType}
                  className="beta-input"
                  autoComplete={field.id === 'email' ? 'email' : 'name'}
                  required={field.required}
                  disabled={preparing}
                />
              )}
            </div>
          ))}
          <div className="beta-field">
            <label className="beta-row" htmlFor="apply-consent">
              <input
                id="apply-consent"
                name="consent"
                type="checkbox"
                required
                checked={consent}
                aria-describedby="apply-consent-hint"
                onChange={(event) => setConsent(event.target.checked)}
                disabled={preparing}
              />
              <span>{CONSENT_TEXT}</span>
            </label>
            <p className="beta-note">보관 기간: {PRIVACY_NOTICE.retentionRules.join(' ')}</p>
            {consent ? null : (
              <p id="apply-consent-hint" className="beta-note">
                동의해야 신청할 수 있어요.
              </p>
            )}
          </div>
          <button
            type="submit"
            className="beta-btn beta-btn-primary"
            disabled={preparing || !consent}
            aria-describedby={consent ? undefined : 'apply-consent-hint'}
          >
            신청 준비 중
          </button>
          {result ? <ApplyResultNote result={result} /> : null}
        </form>
        <p className="beta-note">{MAIL_PURPOSE_TEXT}</p>
        <p className="beta-note">신청 후 결과는 결과 안내 화면에서 확인하는 방법을 볼 수 있어요.</p>
        <p className="beta-note">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.privacy}>
            개인정보 처리방침(초안) 보기
          </Link>
        </p>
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

// 신청 결과 안내. 접수는 서버가 received를 돌려줄 때만 보여 준다.
function ApplyResultNote({ result }: { result: ApplyResult }) {
  const copy: Record<ApplyResult['kind'], string> = {
    received: '신청이 접수됐어요. 검토 후 초대 링크를 보내드려요.',
    input_error: '입력 내용을 확인해 주세요.',
    retryable: '지금은 접수할 수 없어요. 잠시 후 다시 시도해 주세요.',
    unavailable: '신청 접수 준비 중이에요.',
  };
  return (
    <p className="beta-note" role="status">
      {copy[result.kind]}
    </p>
  );
}
