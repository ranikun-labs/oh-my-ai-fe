// 첫 연결까지의 6단계 여정. 단계 이름은 사용자가 이해하는 말로 쓴다.
const JOURNEY_STEPS = [
  '소개',
  '회원가입',
  '이메일 인증·로그인',
  'Claude 연결 안내',
  '권한 허용',
  '연결 확인·첫 사용',
] as const;

// 지금 몇 번째 단계인지 한 줄로만 보인다. 화면 낭독기에는 무엇의 단계인지도 함께 읽어 준다.
export function JourneyStepper({ current }: { current: 1 | 2 | 3 | 4 | 5 | 6 }) {
  return (
    <p className="beta-note">
      <span className="beta-sr-only">첫 연결까지의 단계 </span>
      <span>
        {current}/6 · {JOURNEY_STEPS[current - 1]}
      </span>
    </p>
  );
}
