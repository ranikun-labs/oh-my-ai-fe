import type { HubResult } from './types';

// client는 예외를 던지지 않기로 했지만, 그래도 던지면 화면이 잠긴 채 멈춘다. 여기서 실패 결과로 바꾼다.
// 요청이 서버에 닿았는지 모르는 경우이므로 '저장되지 않았다'고 단정하지 않는 오류를 쓴다.
export async function safely<T>(work: () => Promise<HubResult<T>>): Promise<HubResult<T>> {
  try {
    return await work();
  } catch {
    return { ok: false, error: 'TEMPORARILY_UNAVAILABLE' };
  }
}
