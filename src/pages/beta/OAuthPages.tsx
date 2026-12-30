import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { ConnectCodeStep } from '@/components/beta/ConnectCodeStep';
import { ConnectMark } from '@/components/beta/ConnectMark';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { devAiAuth, devAiConsentTargets } from '@/lib/devai-auth';
import {
  BETA_ORIGINS,
  CONSENT_CONFIRM_URL,
  CONSENT_SUBMIT_TARGET,
  CONSENT_REDIRECT_ORIGIN,
  CONSENT_TOKEN_URL,
} from '@/constants/beta-api';
import { CLAUDE_CONNECTORS_URL } from '@/constants/claude-links';
import {
  inDisplayOrder,
  markAppName,
  permissionMeaning,
  shortAppName,
} from '@/constants/consent-permissions';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';
import {
  buildLoginPath,
  isConsentEntry,
  isReauthFor,
  reauthState,
  type ConsentEntry,
} from '@/lib/beta-api/consent-entry';
import { parseApiOrigin } from '@/lib/beta-api/origin';
import {
  createConsentApi,
  isLoginProofFailure,
  needsReentry,
  type BearerProvider,
  type ConsentApi,
  type ConsentFailure,
  type ConsentTargets,
} from '@/lib/beta-api/consent';
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import { recoverFromUnauthenticated, signOut } from '@/lib/beta-api/auth-session';
import { DISCONNECT_CONFIG, isDisconnectReady } from '@/lib/beta-api/disconnect-handoff';
import { rateLimitedText } from '@/lib/beta-api/rate-limit';
import { defaultBearerProvider } from '@/lib/beta-api/bearer';

// 서버가 검증한 연결 요청 정보. 값이 없으면(null) 요청 앱·권한을 보여 주지 않고 허용을 막는다.
// 이 화면은 요청을 스스로 만들거나 추정하지 않는다. 검증된 값은 OAuth 연결 PR에서 여기로 넘긴다.
export interface VerifiedConsentRequest {
  appName: string;
  permissions: readonly string[];
  // 허용하면 연결될 계정의 가린 표시. 확인할 수 없으면 없다(추측해서 채우지 않는다).
  account?: string | null;
}

export type ConsentDecision = 'allow' | 'deny';

// 서버 동의 API 연결 정보. clientId·interactionUid·bindingHash는 서버가 검증한 값을 그대로 넘긴다.
// Bearer 획득·갱신 경로는 FE에 아직 없어 api 생성 시 주입한다(미확정). 동의 토큰은 이 화면 안에서만 잠깐 쓰고 저장하지 않는다.
export interface ConsentConnection {
  api: ConsentApi;
  // 생략하면 /login 진입 쿼리를 검사해 라우터 state로 넘어온 값을 쓴다. 둘 다 없으면 허용은 비활성이다.
  entry?: ConsentEntry;
}

type ConsentFlow =
  | 'idle'
  | 'working'
  | 'sent'
  | 'denied'
  | 'login'
  | { failure: ConsentFailure; retryAfter?: number };

// 실패 결과를 화면 상태로 바꾼다. 형식이 맞지 않는 성공은 실패로 본다.
const failedFlow = (result: {
  kind: string;
  reason?: ConsentFailure;
  retryAfter?: number;
}): ConsentFlow => ({
  failure: (result.kind === 'error' ? result.reason : undefined) ?? 'failed',
  retryAfter: result.retryAfter,
});

interface OAuthConsentPageProps {
  request?: VerifiedConsentRequest | null;
  consent?: ConsentConnection | null;
  // OAuth 호스트(미정이면 null). null이면 이동하지 않고 연결 완료도 표시하지 않는다.
  oauthHost?: string | null;
  // 최상위 이동 함수. 테스트에서 바꿔 끼운다.
  navigateTo?: (url: string) => void;
  submitTarget?: string | null;
  submit?: SubmitFn<{ decision: ConsentDecision }>;
  // consent가 없을 때 기본 동의 API를 만드는 입력. 테스트에서 합성 값을 넣는다. 기본은 상수(현재 null)와 로그인 메모리 토큰이다.
  consentTargets?: ConsentTargets;
  getBearer?: BearerProvider;
  // 테스트용 fetch 주입점. 없으면 전역 fetch.
  fetchImpl?: typeof fetch;
}

// G4 동의 토큰 만료(300초)가 이 시간 안으로 다가오면 확정 대신 토큰을 다시 받는다. 제안값이다.
const TOKEN_EXPIRY_MARGIN_MS = 30_000;

// 기본 연결의 대상. 켜짐: 승인 Origin 아래 기존 계약 경로(G4·G2)와 설정된 OAuth issuer Origin. 꺼짐: 기존 상수(현재 null이라 준비 중).
// 꺼짐: 승인 OAuth Origin 상수(CONSENT_REDIRECT_ORIGIN, RPL-519). 값이 없으면 null이라 이동하지 않는다.
const DEFAULT_CONSENT_TARGETS: ConsentTargets = DEVAI_AUTH_ENABLED
  ? devAiConsentTargets
  : { confirmUrl: CONSENT_CONFIRM_URL, tokenUrl: CONSENT_TOKEN_URL };
const DEFAULT_OAUTH_HOST: string | null = DEVAI_AUTH_ENABLED
  ? BETA_ORIGINS.oauthIssuerOrigin
  : CONSENT_REDIRECT_ORIGIN;

// `/oauth/consent` 연결 허용 화면. 검증된 요청이 없고 제출 경로가 null이면 아무 요청도 보내지 않는다.
export function OAuthConsentPage({
  request = null,
  consent = null,
  oauthHost = DEFAULT_OAUTH_HOST,
  navigateTo = (url: string) => window.location.assign(url),
  submitTarget = CONSENT_SUBMIT_TARGET,
  submit,
  consentTargets = DEFAULT_CONSENT_TARGETS,
  getBearer = defaultBearerProvider,
  fetchImpl,
}: OAuthConsentPageProps = {}) {
  const { phase, run, ready, busy } = useGatedSubmit<{ decision: ConsentDecision }>(
    submitTarget,
    submit,
  );
  // 인증 연결이 켜진 기본 연결(주입 consent·제출 경로 없음)에서는 화면 진입 때 G4로 동의 토큰을 받고, 그 응답의 client로 앱·권한을 표시한다.
  const devaiDefault = DEVAI_AUTH_ENABLED && consent === null && submitTarget === null;
  const [prepared, setPrepared] = useState<VerifiedConsentRequest | null>(null);
  const tokenRef = useRef<{ consentToken: string; issuedWith: string; expiresAtMs: number } | null>(
    null,
  );
  const prepareStarted = useRef<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const view = devaiDefault ? prepared : request;
  const verified = view !== null;
  const { confirmUrl, tokenUrl, codeRequestUrl, codeConfirmUrl } = consentTargets;
  // consent prop이 없고 기존 제출 경로(submitTarget)도 없으면 로그인 Bearer로 만든 기본 동의 API를 쓴다.
  const defaultApi = useMemo(
    () =>
      createConsentApi({
        targets: { confirmUrl, tokenUrl, codeRequestUrl, codeConfirmUrl },
        getBearer,
        fetchImpl,
      }),
    [confirmUrl, tokenUrl, codeRequestUrl, codeConfirmUrl, getBearer, fetchImpl],
  );
  const effectiveConsent: ConsentConnection | null =
    consent ?? (submitTarget === null ? { api: defaultApi } : null);
  // 로그인 Bearer 기반 기본 연결일 때만 401을 로그인 안내로 바꾼다. 주입된 consent는 기존 재진입 안내를 유지한다.
  const effectiveDefault = consent === null ? effectiveConsent : null;
  const routerState = useLocation().state as { consentEntry?: unknown } | null;
  const stateEntry = isConsentEntry(routerState?.consentEntry) ? routerState.consentEntry : null;
  // 두 출처(prop·router state)에 같은 런타임 검증을 적용한다. 검증을 통과한 값만 쓰며, 이 값은 인증 근거가 아니다.
  const propEntry = isConsentEntry(effectiveConsent?.entry) ? effectiveConsent.entry : null;
  const entry = propEntry ?? stateEntry;
  // 이 연결 요청에서 이미 한 번 다시 로그인하고 돌아왔는지 여부.
  const reauthenticated = entry !== null && isReauthFor(routerState, entry.interactionUid);
  const [flow, setFlow] = useState<ConsentFlow>('idle');
  const flowInFlight = useRef(false);
  // 연결 정보가 있으면 허용은 서버 동의 API 경로로만 보낸다. 대상이 null이면 준비 중으로 남는다.
  const consentReady =
    effectiveConsent !== null &&
    entry !== null &&
    effectiveConsent.api.isConfirmAvailable() &&
    effectiveConsent.api.isTokenAvailable();
  const flowDone =
    flow === 'sent' ||
    flow === 'denied' ||
    (typeof flow === 'object' && (needsReentry(flow.failure) || isLoginProofFailure(flow.failure)));
  // 어떤 허용 경로든 서버 검증 request와 유효한 entry가 모두 있어야 한다.
  // 거부는 주입 연결이 있거나 기본 연결이 준비됐을 때만 서버 없이 화면에서 처리한다.
  const denyViaConsent = consent !== null || consentReady;
  const allowReady = entry !== null && (effectiveConsent !== null ? consentReady : ready);
  // (주입된 consent는 자기 Bearer 공급자를 쓰므로 사전 확인은 기본 연결에만 한다.)
  // 로그인 Bearer가 없거나 서버가 401로 거절했으면 허용 대신 로그인 안내를 보인다. 동의 API가 준비된 경우에만 해당한다.
  const loginNeeded =
    consentReady && (flow === 'login' || (consent === null && getBearer() === null));
  // 요청 정보를 기다리는 중인지 여부. 첫 준비, 다시 준비하기, 로그인 정보 갱신이 모두 해당한다. 실패하면 flow가 failure로 바뀌어 끝난다.
  const loadingRequest =
    devaiDefault &&
    !verified &&
    consentReady &&
    !loginNeeded &&
    (flow === 'idle' || flow === 'working');
  // 기다리는 중이거나 로그인이 먼저인 때는 요청이 잘못됐다고 말하지 않는다.
  const loginProofFailed = typeof flow === 'object' && isLoginProofFailure(flow.failure);
  // 요청 과다는 잠시 뒤 다시 준비하면 되므로 연결을 처음부터 다시 시작하라고 하지 않는다.
  const rateLimited = typeof flow === 'object' && flow.failure === 'rate_limited';
  const unverifiedWarning =
    !verified && !loadingRequest && !loginNeeded && !loginProofFailed && !rateLimited;
  const allowEnabled =
    verified &&
    allowReady &&
    (!devaiDefault || tokenReady) &&
    !loginNeeded &&
    !busy &&
    flow !== 'working' &&
    !(effectiveConsent !== null && flowDone);

  // nonce는 최상위 이동 URL에만 쓰고 저장·로그·화면에 남기지 않는다. 호스트가 없거나 형식이 틀리면 이동하지 않고 완료도 표시하지 않는다.
  function finishWithNonce(nonce: string): ConsentFlow {
    const host = parseApiOrigin(oauthHost);
    if (host === null) return { failure: 'failed' };
    const url = new URL('/oauth/login/callback', host);
    url.searchParams.set('nonce', nonce);
    navigateTo(url.toString());
    return 'sent';
  }

  async function readBearer(): Promise<string | null> {
    try {
      return (await getBearer()) || null;
    } catch {
      return null;
    }
  }

  // 켜짐 기본 연결: 화면 진입 때 G4 동의 토큰을 받고 응답의 client(name·scopes)로 앱·권한을 표시한다.
  // 토큰은 ref(메모리)에만 두고 저장·로그·화면에 내지 않는다. 401이면 refresh 1회 뒤 1회만 다시 받고, 안 되면 로그인 안내로 보낸다.
  async function prepareConsent(conn: ConsentConnection, ids: ConsentEntry) {
    const ref = {
      clientId: ids.clientId,
      interactionUid: ids.interactionUid,
      ...(ids.scope !== undefined ? { scope: ids.scope } : {}),
    };
    try {
      let issued = await conn.api.issueToken(ref);
      if (issued.kind === 'error' && issued.reason === 'unauthenticated') {
        const recovered = await recoverFromUnauthenticated();
        if (typeof recovered === 'object') {
          setFlow({ failure: recovered.reason, retryAfter: recovered.retryAfter });
          return;
        }
        if (recovered === 'refreshed') {
          issued = await conn.api.issueToken(ref);
        }
        if (issued.kind === 'error' && issued.reason === 'unauthenticated') {
          await signOut();
          setFlow('login');
          return;
        }
      }
      if (issued.kind !== 'issued' || issued.client === undefined) {
        setFlow(failedFlow(issued));
        return;
      }
      tokenRef.current = {
        consentToken: issued.consentToken,
        issuedWith: issued.issuedWith,
        expiresAtMs: Date.now() + issued.expiresIn * 1000,
      };
      setTokenReady(true);
      setPrepared({
        appName: issued.client.name,
        permissions: issued.client.scopes.split(' '),
        // 확정은 이 토큰을 받은 로그인으로만 보낸다. 그래서 같은 로그인의 계정만 보인다.
        account: devAiAuth.getAccountLabel(issued.issuedWith),
      });
      setFlow('idle');
    } catch {
      setFlow({ failure: 'lost' });
    }
  }

  // 화면에 들어오면(유효한 entry와 로그인 Bearer가 있을 때) 한 번만 G4를 호출한다.
  useEffect(() => {
    if (!devaiDefault || !consentReady || entry === null || effectiveConsent === null) return;
    if (getBearer() === null) return;
    if (prepareStarted.current === entry.interactionUid) return;
    prepareStarted.current = entry.interactionUid;
    void prepareConsent(effectiveConsent, entry);
    // 진입 값이 바뀔 때만 다시 받는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devaiDefault, consentReady, entry?.interactionUid]);

  // 확정이 실패한 뒤 막히지 않도록, 사용자가 누를 때마다 새 G4 토큰을 1회 받는다.
  async function reprepare(conn: ConsentConnection, ids: ConsentEntry) {
    if (flowInFlight.current) return;
    flowInFlight.current = true;
    tokenRef.current = null;
    setTokenReady(false);
    setPrepared(null);
    setFlow('working');
    try {
      await prepareConsent(conn, ids);
    } finally {
      flowInFlight.current = false;
    }
  }

  // 켜짐 기본 연결의 허용: 진입 때 받은 토큰으로 G2 확정 1회. 토큰은 한 번 쓰면 버리고 다시 보내지 않는다.
  async function confirmPrepared(conn: ConsentConnection, ids: ConsentEntry) {
    const token = tokenRef.current;
    if (flowInFlight.current || token === null) return;
    flowInFlight.current = true;
    tokenRef.current = null;
    setTokenReady(false);
    setFlow('working');
    try {
      // 토큰 만료(300초)가 가까우면 확정을 보내지 않고 새 토큰을 1회 다시 받는다. 사용자는 갱신된 화면을 확인하고 다시 누른다.
      if (Date.now() >= token.expiresAtMs - TOKEN_EXPIRY_MARGIN_MS) {
        setPrepared(null);
        await prepareConsent(conn, ids);
        return;
      }
      // FE 안에서 Bearer가 발급 때와 달라진 경우(같은 탭의 다른 로그인 등)는 서버 401이 아니다. 이미 새 Access가 있으므로
      // refresh 없이 G4만 다시 받는다. 로그아웃(null)은 아래 일반 경로(복구 시도 없이 로그인 안내)를 따른다.
      const bearerNow = await readBearer();
      if (bearerNow !== null && bearerNow !== token.issuedWith) {
        setPrepared(null);
        await prepareConsent(conn, ids);
        return;
      }
      const result = await conn.api.confirm({
        clientId: ids.clientId,
        interactionUid: ids.interactionUid,
        bindingHash: ids.bindingHash,
        consentToken: token.consentToken,
        issuedWith: token.issuedWith,
        ...(ids.scope !== undefined ? { scope: ids.scope } : {}),
      });
      if (result.kind === 'confirmed') {
        setFlow(finishWithNonce(result.nonce));
      } else if (result.kind === 'error' && result.reason === 'unauthenticated') {
        // 토큰은 발급 때의 access(jti)에 묶여 있다. 새 토큰을 다시 받고 사용자가 다시 확인한다.
        const recovered = await recoverFromUnauthenticated();
        if (recovered === 'refreshed') {
          setPrepared(null);
          await prepareConsent(conn, ids);
        } else if (typeof recovered === 'object') {
          setFlow({ failure: recovered.reason, retryAfter: recovered.retryAfter });
        } else {
          await signOut();
          setFlow('login');
        }
      } else {
        setFlow(failedFlow(result));
      }
    } catch {
      setFlow({ failure: 'lost' });
    } finally {
      flowInFlight.current = false;
    }
  }

  // 토큰 발급 -> 확인 1회. 토큰은 지역 변수로만 두고 어떤 실패에서도 다시 보내지 않는다.
  async function allowViaConsentApi(conn: ConsentConnection, ids: ConsentEntry) {
    if (flowInFlight.current) return;
    flowInFlight.current = true;
    setFlow('working');
    try {
      // 켜짐 경로에서만 쿼리로 받은 scope를 발급·확정 본문에 싣는다(꺼짐은 기존 본문 그대로). 화면 표시는 서버 응답 기준이다.
      const ref = {
        clientId: ids.clientId,
        interactionUid: ids.interactionUid,
        ...(DEVAI_AUTH_ENABLED && ids.scope !== undefined ? { scope: ids.scope } : {}),
      };
      // 토큰 발급과 확인은 api.allow 안에서만 이어지고, 토큰은 이 화면으로 나오지 않는다.
      const bearerBefore = await readBearer();
      let result = await conn.api.allow(ref, ids.bindingHash);
      // 기본 연결의 401은 복구를 먼저 시도한다. 꺼짐: 복구 없이 토큰을 버리고 로그인 안내. 켜짐: refresh 1회 성공 시 1회만 다시 시도한다.
      let signedOut = false;
      if (
        conn === effectiveDefault &&
        result.kind === 'error' &&
        result.reason === 'unauthenticated'
      ) {
        const bearerMid = await readBearer();
        if (bearerBefore !== null && bearerMid !== null && bearerMid !== bearerBefore) {
          setFlow('idle');
          return;
        }
        const recovered = await recoverFromUnauthenticated();
        if (typeof recovered === 'object') {
          setFlow({ failure: recovered.reason, retryAfter: recovered.retryAfter });
          return;
        }
        if (recovered === 'refreshed') {
          result = await conn.api.allow(ref, ids.bindingHash);
        } else {
          signedOut = true;
        }
      }
      if (signedOut) {
        setFlow('login');
      } else if (result.kind === 'confirmed') {
        setFlow(finishWithNonce(result.nonce));
      } else if (
        conn === effectiveDefault &&
        result.kind === 'error' &&
        result.reason === 'unauthenticated'
      ) {
        // 복구(refresh) 뒤 재시도도 401이면 더 반복하지 않고 로그아웃 상태로 두고 로그인 안내로 보낸다.
        await signOut();
        setFlow('login');
      } else {
        setFlow(failedFlow(result));
      }
    } catch {
      setFlow({ failure: 'lost' });
    } finally {
      flowInFlight.current = false;
    }
  }

  // Google로 로그인한 이용자의 연결 확인. 끝나면 새 토큰을 받아 앱과 권한을 보여 주고 허용을 따로 묻는다.
  if (
    devaiDefault &&
    effectiveConsent !== null &&
    entry !== null &&
    typeof flow === 'object' &&
    flow.failure === 'connect_confirmation_required'
  ) {
    return (
      <ConnectCodeStep
        key={entry.interactionUid}
        api={effectiveConsent.api}
        entry={entry}
        onVerified={() => void reprepare(effectiveConsent, entry)}
        onFailure={(failure) => setFlow({ failure })}
        onSignedOut={() => setFlow('login')}
      />
    );
  }

  return (
    <AuthFrame
      titleId="consent-title"
      title={
        verified
          ? `${shortAppName(view.appName)}에서 Dev\u00a0AI를 사용하도록 허용할까요?`
          : '연결 허용 요청'
      }
      // 확인된 요청이면 무엇을 연결하는지 보인다.
      step={verified ? <ConnectMark app={markAppName(view.appName)} /> : null}
      below={
        devaiDefault ? null : (
          <p className="auth-center" role="status">
            아직 연결 준비 중이에요. 연결이 열리면 이 화면에서 허용할 수 있어요.
          </p>
        )
      }
    >
      {/* 기다리는 동안의 안내와, 확인이 끝나 제목이 바뀐 것을 같은 알림 구역에서 읽어 준다. 끝난 뒤의 문장은 화면에 보이지 않는다. */}
      {loadingRequest || verified ? (
        <p className={loadingRequest ? 'beta-alert' : 'beta-sr-only'} role="status">
          {loadingRequest
            ? '요청 정보를 불러오고 있어요. 처음에는 10초 넘게 걸릴 수 있어요.'
            : '요청 정보를 확인했어요. 내용을 보고 허용할지 정해 주세요.'}
        </p>
      ) : null}
      {verified ? (
        <>
          {/* 서버가 확인한 이름과 도메인을 그대로 보인다. 다른 앱의 사칭을 알아보는 단서다. */}
          <dl className="beta-kv consent-app">
            <dt>요청 앱</dt>
            <dd>{view.appName}</dd>
            {view.account && !loginNeeded ? (
              <>
                <dt>로그인한 계정</dt>
                <dd>{view.account}</dd>
              </>
            ) : null}
          </dl>
          <ConsentScope permissions={inDisplayOrder(view.permissions)} />
        </>
      ) : null}
      {unverifiedWarning ? (
        <div className="beta-alert beta-alert-warn" role="status">
          <p>
            <strong>요청 정보를 확인할 수 없어요</strong>
          </p>
          <p>요청 앱과 권한이 확인되기 전에는 허용할 수 없어요.</p>
          <p>다음 행동: 연결 안내로 돌아가 AI 연결을 다시 시작해 주세요.</p>
        </div>
      ) : null}

      {/* 검증 전에는 권한 목록을 만들지 않는다. */}
      {verified ? null : (
        <div className="beta-scope-grid">
          {unverifiedWarning ? (
            <section className="beta-scope-block" aria-labelledby="consent-allow-title">
              <h2 id="consent-allow-title" className="beta-h3">
                허용하면 주는 범위
              </h2>
              <p className="beta-note">요청 권한을 확인할 수 없어 표시하지 않아요.</p>
            </section>
          ) : null}
          <section className="beta-scope-block" aria-labelledby="consent-deny-title">
            <h2 id="consent-deny-title" className="beta-h3">
              허용해도 주지 않는 범위
            </h2>
            <ul className="beta-list">
              <li>요청에 없는 권한은 포함되지 않아요.</li>
              <li>
                Dev AI 도구는 안내만 돌려줘요. 코드 수정·명령 실행은 연결한 AI가 하고, 이 허용으로
                생기지 않아요.
              </li>
            </ul>
          </section>
        </div>
      )}

      {/* 권한 수와 관계없이 두 버튼을 같은 크기로 나란히 둔다. 자리가 모자라면 CSS가 위아래로 바꾼다(consent-choices). */}
      <div className="beta-row consent-choices">
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          disabled={!allowEnabled}
          aria-describedby={
            verified
              ? 'consent-period consent-note'
              : unverifiedWarning
                ? 'consent-note'
                : undefined
          }
          onClick={() => {
            if (!verified || entry === null) return;
            if (effectiveConsent !== null && devaiDefault) {
              void confirmPrepared(effectiveConsent, entry);
            } else if (effectiveConsent !== null) void allowViaConsentApi(effectiveConsent, entry);
            else void run({ decision: 'allow' });
          }}
        >
          {allowReady ? '허용하기' : '허용하기 · 준비 중'}
        </button>
        <button
          type="button"
          className="beta-btn beta-btn-second consent-deny"
          disabled={
            denyViaConsent
              ? !verified || busy || flow === 'working' || flow === 'denied' || flow === 'sent'
              : !verified || !ready || busy
          }
          onClick={() => (denyViaConsent ? setFlow('denied') : void run({ decision: 'deny' }))}
        >
          {denyViaConsent || ready ? '거부하기' : '거부하기 · 준비 중'}
        </button>
      </div>
      <div className="auth-center">
        <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
          나중에 해제하는 방법 보기
        </Link>
        <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
          취소하고 연결 안내로 돌아가기
        </Link>
      </div>
      {verified || unverifiedWarning ? (
        <p id="consent-note" className="beta-note">
          {verified
            ? '허용하면 이 요청 앱이 위 권한만 쓰게 돼요.'
            : '요청 정보가 확인되기 전에는 허용 버튼이 켜지지 않아요.'}
        </p>
      ) : null}

      {phase === 'submitting' ? (
        <p className="beta-note" role="status">
          처리 중이에요. 잠시만 기다려 주세요.
        </p>
      ) : null}
      {phase === 'failed' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          요청을 처리하지 못했어요. 연결 안내에서 다시 시작해 주세요.
        </p>
      ) : null}
      {phase === 'expired' ? <AuthStatusGuidance kind="session_expired" /> : null}
      {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
      {flow === 'working' && !loadingRequest ? (
        <p className="beta-note" role="status">
          처리 중이에요. 잠시만 기다려 주세요.
        </p>
      ) : null}
      {flow === 'sent' ? (
        <p className="beta-note" role="status">
          허용 확인을 마쳤어요. 연결을 이어가는 화면으로 이동하고 있어요.
        </p>
      ) : null}
      {/* 스스로 고른 결과라 경고 색을 쓰지 않는다. */}
      {flow === 'denied' ? (
        <p className="beta-alert" role="status">
          허용하지 않기로 했어요. 이 화면에서는 서버에 요청을 보내지 않아요. 이미 진행 중인 연결이
          있는지는 여기서 확인할 수 없어요. 연결은 완료되지 않았어요. 필요하면 Claude로 돌아가 다시
          연결해 주세요.
        </p>
      ) : null}
      {loginNeeded && entry !== null ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>먼저 로그인해 주세요</strong>
          </p>
          <p>로그인 정보가 없거나 만료됐어요. 로그인하면 이 허용 화면으로 돌아와요.</p>
          <Link
            className="beta-link"
            to={buildLoginPath(entry)}
            state={reauthenticated ? reauthState(entry) : undefined}
          >
            로그인하러 가기
          </Link>
        </div>
      ) : null}
      {typeof flow === 'object' && !loginProofFailed ? (
        <ConsentFailureNotice failure={flow.failure} retryAfter={flow.retryAfter} />
      ) : null}
      {typeof flow === 'object' && loginProofFailed && entry !== null ? (
        <LoginProofNotice failure={flow.failure} entry={entry} reauthenticated={reauthenticated} />
      ) : null}
      {devaiDefault &&
      typeof flow === 'object' &&
      !loginProofFailed &&
      flow.failure !== 'not_granted' &&
      flow.failure !== 'approval_pending' &&
      effectiveConsent !== null &&
      entry !== null ? (
        // 실패한 토큰은 다시 보내지 않는다. 누를 때마다 새 G4 토큰을 1회 받는다(자동 반복 없음).
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={busy}
          onClick={() => void reprepare(effectiveConsent, entry)}
        >
          다시 준비하기
        </button>
      ) : null}
    </AuthFrame>
  );
}

// 확인된 요청의 권한. 아는 권한은 할 수 있는 일로 풀고 원래 이름도 남긴다. 모르는 권한은 이름 그대로 보인다.
// 문서 고치기·지우기 권한에 따라 "내 문서에 무엇을 할 수 있는지"를 말한다. 권한이 없으면 아무 문장도 없다.
// 주의: 두 권한은 서로 포함하지 않는다. 각 조합이 맞는 말만 보인다.
function documentChangeNote(canUpdate: boolean, canDelete: boolean, createsDocuments: boolean) {
  if (canUpdate && canDelete) {
    return ' 연결한 AI가 저장된 문서를 고치고 지울 수 있어요. 고치기 전 내용과 지운 문서는 되살릴 수 없어요.';
  }
  if (canUpdate) {
    return ' 연결한 AI가 저장된 문서를 고칠 수 있어요. 고치기 전 내용은 되살릴 수 없어요. 지우지는 못해요.';
  }
  if (canDelete) {
    return ' 연결한 AI가 저장된 문서를 지울 수 있어요. 지운 문서는 되살릴 수 없어요. 고치지는 못해요.';
  }
  return createsDocuments ? ' 저장된 문서를 고치거나 지우지는 못해요.' : null;
}

function ConsentScope({ permissions }: { permissions: readonly string[] }) {
  const known = permissions.filter((permission) => permissionMeaning(permission) !== null);
  const readsDocuments = known.includes('documents:read');
  const createsDocuments = known.includes('documents:create');
  const updatesDocuments = known.includes('documents:update');
  const deletesDocuments = known.includes('documents:delete');
  const touchesDocuments =
    readsDocuments || createsDocuments || updatesDocuments || deletesDocuments;
  return (
    <>
      <section className="consent-scope" aria-labelledby="consent-allow-title">
        <h2 id="consent-allow-title">허용하면 할 수 있는 일</h2>
        {permissions.length > 0 ? (
          <ul className="consent-list">
            {permissions.flatMap((permission) =>
              (permissionMeaning(permission) ?? [permission]).map((text) => (
                <li key={`${permission} ${text}`}>{text}</li>
              )),
            )}
          </ul>
        ) : (
          <p className="beta-note">요청된 권한이 없어요.</p>
        )}
        {createsDocuments && !readsDocuments ? (
          <p className="beta-note">
            문서를 읽는 권한은 요청하지 않았어요. 그래서 내 문서 허브의 카테고리 목록도 읽지 못해요.
          </p>
        ) : null}
        {known.length > 0 ? <p className="beta-note">권한 이름: {known.join(', ')}</p> : null}
      </section>
      {/* 지우기는 되돌릴 수 없다. 눈에 띄는 경고로 따로 보인다. 지우기 권한이 없으면 이 경고는 없다. */}
      {deletesDocuments ? (
        <div className="beta-alert beta-alert-warn" role="note">
          <p>
            <strong>지운 문서는 되살릴 수 없어요</strong>
          </p>
          <p>허용하면 연결한 AI가 문서를 지울 수 있어요.</p>
        </div>
      ) : null}
      <div className="consent-limits">
        <p className="beta-note">
          {/* 문서를 읽거나 저장하거나 고치거나 지우는 권한이 있으면 안내만 한다는 말은 사실이 아니다. */}
          {touchesDocuments
            ? '코드나 내 컴퓨터의 파일을 바꾸지 못하고, 수정과 실행은 연결한 AI가 해요.'
            : 'Dev AI는 안내만 해요. 파일이나 코드를 바꾸지 못하고, 수정과 실행은 연결한 AI가 해요.'}
          {createsDocuments ? ' 저장한 문서는 Dev AI 서버에 보관돼요.' : null}
          {documentChangeNote(updatesDocuments, deletesDocuments, createsDocuments)}
          {readsDocuments ? ' 읽은 문서 내용은 요청 앱으로 전달돼요.' : null}
          {known.includes('mcp:read')
            ? ' 절차를 찾거나 검사할 때 보낸 글은 Dev AI 서버로 전달돼요.'
            : null}
        </p>
        {/* 연결이 이어지는 기간은 인증 계약의 값이다. 직접 끊기는 해제 기능을 켠 빌드에서만 말한다. */}
        <p id="consent-period" className="beta-note">
          한 번 허용하면 최대 90일 동안 이어지고, 30일 동안 쓰지 않으면 끊겨요.
          {isDisconnectReady(DISCONNECT_CONFIG) ? ' 언제든 직접 끊을 수 있어요.' : null}
        </p>
      </div>
    </>
  );
}

// 첫 연결이 끝나지 못했을 때의 다음 행동(Owner 결정). 성공하지 않은 연결을 성공처럼 말하지 않는다.
const RECONNECT_GUIDE = 'Claude로 돌아가 다시 연결해 주세요.';

// 연결용 로그인 확인이 안 됐을 때의 안내. 토큰을 갱신하거나 같은 요청을 다시 보내지 않는다.
// 다시 로그인은 연결 요청 하나에 한 번만 권한다. 그 뒤에도 거부되면 Claude에서 새로 시작하게 해 같은 안내가 되풀이되지 않게 한다.
function LoginProofNotice({
  failure,
  entry,
  reauthenticated,
}: {
  failure: ConsentFailure;
  entry: ConsentEntry;
  reauthenticated: boolean;
}) {
  if (failure === 'recent_login_required' && !reauthenticated) {
    return (
      <div className="beta-alert beta-alert-warn" role="alert">
        <p>
          <strong>다시 로그인해 주세요</strong>
        </p>
        <p>
          연결을 허용하려면 이 연결 요청에서 로그인한 지 10분이 지나지 않아야 해요. 로그인하면 이
          허용 화면으로 돌아와요.
        </p>
        <Link className="beta-link" to={buildLoginPath(entry)} state={reauthState(entry)}>
          다시 로그인하기
        </Link>
      </div>
    );
  }
  return (
    <div className="beta-alert beta-alert-warn" role="alert">
      <p>
        <strong>Claude에서 연결을 다시 시작해 주세요</strong>
      </p>
      <p>
        이 연결 요청은 더 이어갈 수 없어요. 연결은 완료되지 않았어요. Claude의 커넥터 설정에서 Dev
        AI의 연결(Connect)을 다시 눌러 주세요. Dev AI 웹은 계속 쓸 수 있어요.
      </p>
      <a className="beta-link" href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer">
        Claude 커넥터 설정 열기(새 탭)
      </a>
    </div>
  );
}

// 실패 안내. 승인·권한 여부는 서버 응답에 따른 안내만 하고 FE가 판단하지 않는다.
// 재진입이 필요한 실패는 같은 요청을 다시 보내지 않고, 연결 안내에서 새로 시작하도록 안내한다.
function ConsentFailureNotice({
  failure,
  retryAfter,
}: {
  failure: ConsentFailure;
  retryAfter?: number;
}) {
  if (failure === 'rate_limited') {
    return (
      <p className="beta-alert beta-alert-warn" role="alert">
        {rateLimitedText(retryAfter)} 연결은 아직 완료되지 않았어요.
      </p>
    );
  }
  if (failure === 'not_granted') return <AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" />;
  if (failure === 'approval_pending') return <AuthStatusGuidance kind="approval_pending" />;
  if (needsReentry(failure)) {
    return (
      <div className="beta-alert beta-alert-warn" role="alert">
        <p>
          <strong>허용 요청을 끝내지 못했어요</strong>
        </p>
        <p>같은 요청은 다시 보내지 않아요. 연결이 완료되지 않았어요. {RECONNECT_GUIDE}</p>
      </div>
    );
  }
  if (failure === 'server_busy') return <AuthStatusGuidance kind="error" />;
  return (
    <p className="beta-alert beta-alert-danger" role="alert">
      요청을 처리하지 못했어요. 연결이 완료되지 않았어요. {RECONNECT_GUIDE}
    </p>
  );
}
