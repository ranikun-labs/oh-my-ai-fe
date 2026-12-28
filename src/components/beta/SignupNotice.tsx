import { Link } from 'react-router';

import '@/styles/legal.css';
import { legalDisplayText } from '@/constants/legal-document';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { SIGNUP_CONFIRMATIONS, SIGNUP_LINK_HINT, SIGNUP_NOTICE } from '@/constants/signup-notice';

export const SIGNUP_AGE_ID = 'signup-age';
export const SIGNUP_TERMS_ID = 'signup-terms';
const LINK_HINT_ID = 'signup-link-hint';

export interface SignupNoticeProps {
  title?: string;
  items?: readonly { label: string; text: string }[];
  // 서버에 나이 확인 기록이 이미 있으면 false다. 이때는 약관만 묻는다.
  askAge?: boolean;
  ageConfirmed: boolean;
  termsAgreed: boolean;
  ageError: boolean;
  termsError: boolean;
  onAgeChange: (checked: boolean) => void;
  onTermsChange: (checked: boolean) => void;
  // 흐름 화면에서 항목 이름표의 끝 콜론을 뺀다. 글은 그대로 둔다(뜻 변화 없음, 이름표만 줄 머리로 보임).
  plainLabels?: boolean;
}

// 가입 버튼 위 안내와 필수 확인란. 처리방침은 동의를 받지 않고 안내만 한다.
// 링크는 새 탭으로 연다. 같은 탭에서 열면 입력하던 내용이 사라진다.
export function SignupNotice({
  title = SIGNUP_NOTICE.title,
  items = SIGNUP_NOTICE.items,
  askAge = true,
  ageConfirmed,
  termsAgreed,
  ageError,
  termsError,
  onAgeChange,
  onTermsChange,
  plainLabels = false,
}: SignupNoticeProps) {
  const { age, terms } = SIGNUP_CONFIRMATIONS;
  return (
    <>
      <section aria-labelledby="signup-notice-title" className="signup-notice">
        <h2 id="signup-notice-title" className="beta-label">
          {title}
        </h2>
        <ul className="beta-list">
          {items.map((item) => (
            <li key={item.label}>
              <strong>{plainLabels ? item.label.replace(/:$/, '') : item.label}</strong>{' '}
              {legalDisplayText(item.text)}
            </li>
          ))}
        </ul>
        <p>
          <Link
            className="beta-link"
            to={BETA_ROUTE_PATHS.privacy}
            target="_blank"
            rel="noreferrer"
            aria-describedby={LINK_HINT_ID}
          >
            {SIGNUP_NOTICE.privacyLink}
          </Link>
        </p>
        <span id={LINK_HINT_ID} hidden>
          {SIGNUP_LINK_HINT}
        </span>
      </section>

      {askAge ? (
        <div className="beta-field">
          <label className="signup-check" htmlFor={SIGNUP_AGE_ID}>
            <input
              id={SIGNUP_AGE_ID}
              type="checkbox"
              required
              checked={ageConfirmed}
              onChange={(event) => onAgeChange(event.target.checked)}
              aria-invalid={ageError ? true : undefined}
              aria-describedby={ageError ? 'signup-age-error' : undefined}
            />
            <span>{age.label}</span>
          </label>
          {ageError ? (
            <p id="signup-age-error" className="beta-note" role="alert">
              {age.error}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="beta-field">
        <label className="signup-check" htmlFor={SIGNUP_TERMS_ID}>
          <input
            id={SIGNUP_TERMS_ID}
            type="checkbox"
            required
            checked={termsAgreed}
            onChange={(event) => onTermsChange(event.target.checked)}
            aria-invalid={termsError ? true : undefined}
            aria-describedby={termsError ? 'signup-terms-error' : undefined}
          />
          <span>
            {terms.before}
            <Link
              className="beta-link"
              to={BETA_ROUTE_PATHS.terms}
              target="_blank"
              rel="noreferrer"
              aria-describedby={LINK_HINT_ID}
            >
              {terms.link}
            </Link>
            {terms.after}
          </span>
        </label>
        {termsError ? (
          <p id="signup-terms-error" className="beta-note" role="alert">
            {terms.error}
          </p>
        ) : null}
      </div>
    </>
  );
}
