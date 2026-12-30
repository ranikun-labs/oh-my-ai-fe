// RPL-446 시험용: navigator.locks를 흉내 낸다. 같은 이름의 요청을 한 번에 하나씩 줄 세운다(브라우저의 탭 간 잠금과 같은 순서 규칙).
// 제품 코드에서 import하지 않는다. 시험 파일만 쓴다.
export function installWebLocks(): void {
  const tails = new Map<string, Promise<unknown>>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request(name: string, callback: () => unknown): Promise<unknown> {
        const previous = tails.get(name) ?? Promise.resolve();
        const run = previous.catch(() => undefined).then(callback);
        tails.set(
          name,
          run.catch(() => undefined),
        );
        return run;
      },
    },
  });
}

export function removeWebLocks(): void {
  Reflect.deleteProperty(navigator, 'locks');
}
