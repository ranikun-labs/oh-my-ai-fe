// 서버의 현재 약관·처리방침 조회 상태(RPL-393). 화면은 이 모듈만 읽는다. 조회는 화면 어디서든 한 번만 나가고 결과를 같이 쓴다.
import { useCallback, useEffect, useState } from 'react';

import { DOCUMENT_HUB_OPEN, documentHubOpenNow } from '@/constants/document-hub-open';
import { PRIVACY_VERSION_HUB } from '@/constants/privacy-policy';
import { devAiAuth } from '@/lib/devai-auth';
import type { LegalCurrentResult } from '@/lib/devai-auth/client';
import { signupVersionsFrom, type SignupVersions } from '@/lib/legal-current';

let pending: Promise<LegalCurrentResult> | null = null;
// 끝난 결과. 이미 끝난 조회가 있으면 화면은 첫 그림부터 결과를 쓴다(확인 중 깜빡임과 이른 전송 차단을 막는다).
let settled: LegalCurrentResult | null = null;

// 같은 탭에서는 진행 중이거나 끝난 조회를 다시 쓴다. 호출 자체가 던져져도(목 모듈 등) 조회 실패로 본다.
export function loadLegalCurrent(): Promise<LegalCurrentResult> {
  if (pending === null) {
    pending = Promise.resolve()
      .then(() => devAiAuth.legalCurrent())
      .catch((): LegalCurrentResult => ({ kind: 'unavailable' }))
      .then((value) => {
        settled = value;
        return value;
      });
  }
  return pending;
}

// 시험 전용: 저장된 결과를 모두 버린다. 다음 조회는 새로 나간다.
export function forgetLegalCurrent(): void {
  pending = null;
  settled = null;
}

// 다시 시도: 저장된 결과를 버리고 새로 조회한다.
export function retryLegalCurrent(): Promise<LegalCurrentResult> {
  pending = null;
  settled = null;
  return loadLegalCurrent();
}

export type SignupGate =
  | { kind: 'loading' }
  | { kind: 'ready'; versions: SignupVersions }
  // 조회 실패, 형식 불일치, 404(서버 미배포), 웹에 없는 버전이면 새 가입만 막는다.
  | { kind: 'blocked' };

export function gateOf(result: LegalCurrentResult | null): SignupGate {
  if (result === null) return { kind: 'loading' };
  if (result.kind !== 'ok') return { kind: 'blocked' };
  const versions = signupVersionsFrom(result.current);
  return versions === null ? { kind: 'blocked' } : { kind: 'ready', versions };
}

// 가입 화면용. 서버가 준 약관·처리방침 버전만 가입 요청에 보낸다. 다시 시도 함수를 함께 준다.
export function useSignupGate(): [SignupGate, () => void] {
  const [result, setResult] = useState<LegalCurrentResult | null>(() => settled);
  useEffect(() => {
    let alive = true;
    void loadLegalCurrent().then((value) => {
      if (alive) setResult(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  const retry = useCallback(() => {
    setResult(null);
    void retryLegalCurrent().then(setResult);
  }, []);
  return [gateOf(result), retry];
}

// 문서 허브 메뉴·경로 판정. 서버가 유효 처리방침을 1.2로 알려 주면 연다.
// 조회가 실패하면 이미 시행 시각이 지난 허브를 숨기지 않도록 기존 시각 판정(documentHubOpenNow)을 쓴다.
// 서버 결과가 ok면 서버의 유효 처리방침으로 정하고, 그 밖(null, 실패, 404)은 지역 시각 판정을 쓴다.
export function hubOpenOf(result: LegalCurrentResult | null, localOpen: boolean): boolean {
  if (result === null || result.kind !== 'ok') return localOpen;
  return result.current.privacy.version === PRIVACY_VERSION_HUB;
}

export function useDocumentHubOpen(): boolean {
  const [result, setResult] = useState<LegalCurrentResult | null>(() => settled);
  useEffect(() => {
    // 허브 빌드가 아니면 조회하지 않는다(허브 메뉴와 경로는 빌드 조건으로 이미 빠진다).
    if (!DOCUMENT_HUB_OPEN) return;
    let alive = true;
    void loadLegalCurrent().then((value) => {
      if (alive) setResult(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return hubOpenOf(result, documentHubOpenNow());
}
