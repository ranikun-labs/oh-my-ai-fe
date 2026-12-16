import { useState, type ComponentProps } from 'react';

import { Input } from '@/components/ui/input';

/**
 * 비밀번호 입력 + 표시/숨김 토글. 입력값은 DOM type만 바꾸고 상태로 저장하지 않는다.
 * 토글 버튼은 aria-pressed로 현재 표시 상태를 알린다. 의존성 없음.
 */
export function PasswordInput(props: ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="beta-password">
      <Input {...props} type={shown ? 'text' : 'password'} />
      <button
        type="button"
        className="beta-password-toggle"
        aria-pressed={shown}
        aria-controls={props.id}
        aria-label={shown ? '비밀번호 숨기기' : '비밀번호 표시'}
        onClick={() => setShown((value) => !value)}
      >
        {shown ? '숨기기' : '표시'}
      </button>
    </div>
  );
}
