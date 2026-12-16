import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BETA_APPLICATION_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { betaApi } from '@/lib/beta-api';
import type { ApplyResult } from '@/lib/beta-api/client';
import { INVITE_CONFIRM_MAIL_NOTICE } from '@/pages/beta/applyResult';
import {
  AGE_CONFIRM_TEXT,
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
  // 만 14세 이상 자기확인 체크박스. 개인정보 동의와 별도이며, 기본값은 해제다. 연령 인증이 아니라 신청자의 자기 선언이다.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  // 제출 결과는 서버 응답만 반영한다. received일 때만 접수로 보여 준다.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preparing || !consent || !ageConfirmed) return;
    const data = new FormData(event.currentTarget);
    const next = await betaApi.submitApply({
      email: String(data.get('email') ?? ''),
      name: String(data.get('name') ?? ''),
      introduction: String(data.get('introduction') ?? ''),
      consent,
      ageConfirmed,
    });
    setResult(next);
  }
  // 제출을 막고 있는 체크박스의 안내 문구를 버튼에 연결한다.
  const missingHints =
    [consent ? null : 'apply-consent-hint', ageConfirmed ? null : 'apply-age-hint']
      .filter(Boolean)
      .join(' ') || undefined;
  return (
    <div className="beta-section">
      <section aria-labelledby="apply-title" className="beta-panel">
        {/* OFF에서는 상태 안내를 ApplyClosedNotice 한 곳에만 둔다. ON에서만 상단 상태 줄을 보인다. */}
        {preparing ? null : (
          <p className="beta-state">
            <strong>현재 상태: 신청 받는 중</strong>
            다음 행동: 필수 항목을 입력하고 동의한 뒤 신청해요.
          </p>
        )}
        {preparing ? null : <span className="beta-pill">무료 Private Beta</span>}
        <h1 id="apply-title" className="beta-page-title">
          무료 베타 신청
        </h1>

        {/* 입력값은 POST 본문으로만 보낸다. GET이나 URL 쿼리로 실리지 않게 method를 명시한다. */}
        {preparing ? (
          <ApplyClosedNotice />
        ) : (
          <form
            className="beta-form"
            aria-label="무료 베타 신청 양식"
            method="post"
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
                  <Textarea
                    id={`apply-${field.id}`}
                    name={field.id}
                    className="beta-input"
                    rows={4}
                    disabled={preparing}
                  />
                ) : (
                  <Input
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
                  aria-describedby={consent ? undefined : 'apply-consent-hint'}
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
            <div className="beta-field">
              <label className="beta-row" htmlFor="apply-age">
                <input
                  id="apply-age"
                  name="ageConfirmed"
                  type="checkbox"
                  required
                  checked={ageConfirmed}
                  aria-describedby={ageConfirmed ? undefined : 'apply-age-hint'}
                  onChange={(event) => setAgeConfirmed(event.target.checked)}
                  disabled={preparing}
                />
                <span>{AGE_CONFIRM_TEXT}</span>
              </label>
              {ageConfirmed ? null : (
                <p id="apply-age-hint" className="beta-note">
                  만 14세 이상이어야 신청할 수 있어요.
                </p>
              )}
            </div>
            <button
              type="submit"
              className="beta-btn beta-btn-primary"
              disabled={preparing || !consent || !ageConfirmed}
              aria-describedby={missingHints || undefined}
            >
              {preparing ? '신청 준비 중' : '신청하기'}
            </button>
            {result ? <ApplyResultNote result={result} /> : null}
          </form>
        )}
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
        <p>가입과 연결 절차를 사용 가이드에서 미리 확인할 수 있어요.</p>
        <div className="beta-row">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
            사용 가이드 보기
          </Link>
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
    received: '신청이 접수됐어요. 검토 후 승인된 경우에만 초대 링크(메일)를 보내요.',
    input_error: '입력 내용을 확인해 주세요.',
    retryable: '지금은 접수할 수 없어요. 잠시 후 다시 시도해 주세요.',
    unavailable: '신청 접수 준비 중이에요.',
  };
  return (
    <>
      <p className="beta-note" role="status">
        {copy[result.kind]}
      </p>
      {/* 초대 확인 메일 안내는 접수(received)일 때만 붙인다. 실패·미연결 화면에는 넣지 않는다. */}
      {result.kind === 'received' ? (
        <p className="beta-note">{INVITE_CONFIRM_MAIL_NOTICE}</p>
      ) : null}
    </>
  );
}

// 접수 OFF 안내. 입력 폼과 제출 버튼을 렌더하지 않는다. 가이드와 개인정보 안내 경로만 남긴다.
// 개인정보 안내는 같은 페이지 하단의 기존 고지 영역(#notice-title)을 가리킨다.
function ApplyClosedNotice() {
  return (
    <div className="beta-notice">
      <p className="beta-lead" role="status">
        신청 접수 준비 중이에요. 지금은 입력 내용을 받지 않아서 저장되지 않아요.
      </p>
      <h2 id="closed-title" className="beta-h3">
        접수 시작 시 안내해요
      </h2>
      <p>지금은 신청을 받지 않아요. 접수가 시작되면 이 화면에서 신청할 수 있어요.</p>
      <div className="beta-row">
        <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
          그동안 사용 가이드 보기
        </Link>
        <a className="beta-btn beta-btn-second" href="#notice-title">
          개인정보 안내 보기
        </a>
      </div>
    </div>
  );
}
