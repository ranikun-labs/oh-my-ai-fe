import { PRIVACY_NOTICE } from '@/constants/public-notice';

// 이 화면이 보여 준 약관이 현재 약관이 아닐 때의 안내(409 TERMS_CHANGED). 새 약관은 화면을 새로 열어야 받는다.
export function TermsChangedNotice() {
  return (
    <div className="beta-alert beta-alert-warn" role="alert">
      <p>
        <strong>이용약관이 바뀌었어요</strong>
      </p>
      <p>
        화면을 새로 열어 새 약관을 확인하고 다시 동의해 주세요. 입력한 내용은 지워져요. 새로 열어도
        같은 안내가 나오면 {PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.
      </p>
      <button
        type="button"
        className="beta-btn beta-btn-second"
        onClick={() => window.location.reload()}
      >
        화면 새로 열기
      </button>
    </div>
  );
}
