import { Link } from 'react-router';

import { INVITE_API_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/invite/:token` 초대 확인. 토큰은 화면에 표시하거나 저장·전송하지 않는다.
// 확인(GET)과 수락(POST 1회 소비)은 별도 동작이다. 현재 초대 API가 없어 수락은 비활성이다.
const ERROR_STATES = [
  {
    title: '만료됨',
    text: '초대가 발급된 뒤 72시간이 지났어요. 새 초대가 필요하면 베타 신청 화면에서 다시 요청해 주세요.',
  },
  {
    title: '이미 사용됨',
    text: '이 초대 링크는 이미 한 번 수락됐어요. 가입한 계정으로 로그인해 주세요.',
  },
  {
    title: '유효하지 않음',
    text: '링크가 잘렸거나 잘못된 링크예요. 메일에 있는 링크를 그대로 다시 열어 주세요.',
  },
] as const;

export function InvitePage() {
  const apiReady = INVITE_API_AVAILABILITY === 'available';
  return (
    <div className="beta-section">
      <section aria-labelledby="invite-title" className="beta-panel">
        <span className="beta-pill">초대 확인</span>
        <h1 id="invite-title" className="beta-h2">
          초대 링크 확인
        </h1>
        <p className="beta-lead">
          이 화면을 여는 것만으로는 초대가 사용되지 않아요. 초대 상태를 확인하기만 해요.
        </p>
        <p className="beta-alert beta-alert-warn" role="status">
          {apiReady
            ? '초대 상태를 확인할 수 있어요.'
            : '초대 확인 API가 아직 연결되지 않아서 이 초대가 유효한지 지금은 알 수 없어요.'}
        </p>
      </section>

      <section aria-labelledby="accept-title" className="beta-panel">
        <h2 id="accept-title" className="beta-h3">
          수락
        </h2>
        <p>
          수락 버튼을 누르면 초대가 1회 사용돼요. 수락은 확인과 분리된 별도 요청 1회예요. 한 번
          수락하면 같은 링크로는 다시 들어갈 수 없어요.
        </p>
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          disabled
          aria-describedby="accept-note"
        >
          초대 수락 · 준비 중
        </button>
        <p id="accept-note" className="beta-note">
          초대 수락 API가 연결되면 활성화돼요. 지금은 아무 요청도 보내지 않아요.
        </p>
      </section>

      <section aria-labelledby="error-title" className="beta-panel">
        <h2 id="error-title" className="beta-h3">
          초대가 열리지 않을 때
        </h2>
        <ul className="beta-list">
          {ERROR_STATES.map((state) => (
            <li key={state.title}>
              <strong>{state.title}</strong>: {state.text}
            </li>
          ))}
        </ul>
        <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
          무료 베타 신청 안내 보기
        </Link>
      </section>
    </div>
  );
}
