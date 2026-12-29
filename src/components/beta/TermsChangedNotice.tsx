import { PRIVACY_NOTICE } from '@/constants/public-notice';

// 이 화면이 보여 준 약관이나 처리방침이 현재 것이 아닐 때의 안내(409 TERMS_CHANGED). 오래된 화면은 다시 동의해도 통과하지 않으므로 새로고침이 필요하다.
export function TermsChangedNotice() {
  return (
    <div className="beta-alert beta-alert-warn" role="alert">
      <p>
        <strong>약관이나 개인정보 처리방침이 바뀌었습니다</strong>
      </p>
      <p>
        새로고침해 바뀐 내용을 확인한 뒤 다시 가입해 주세요. 입력한 내용은 지워져요. 새로고침해도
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
