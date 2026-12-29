import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import { BETA_APPLICATION_AVAILABILITY } from '@/constants/availability';
import {
  BETA_LEGACY_ROUTE_PATHS,
  BETA_ROUTE_PATHS,
  DOCUMENT_HUB_PATHS,
  buildConnectSectionPath,
} from '@/constants/routes';
import { BetaApplyPage } from '@/pages/beta/BetaApplyPage';
import { DisconnectReturnPage } from '@/pages/beta/DisconnectReturnPage';
import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';
import { BetaNotFoundPage } from '@/pages/beta/BetaNotFoundPage';
import { BetaResultPage } from '@/pages/beta/BetaResultPage';
import { ConnectPage } from '@/pages/beta/ConnectPage';
import { GuidePage } from '@/pages/beta/GuidePage';
import { InvitePage } from '@/pages/beta/InvitePage';
import { LoginPage } from '@/pages/beta/LoginPage';
import { GoogleLoginCompletePage } from '@/pages/beta/GoogleLoginCompletePage';
import { GoogleSignupConfirmPage } from '@/pages/beta/GoogleSignupConfirmPage';
import { OAuthConsentPage } from '@/pages/beta/OAuthPages';
import { EMAIL_SIGNUP_OPEN } from '@/constants/email-signup-open';
import { EmailOnlySignupCodePage, EmailOnlySignupForm } from '@/pages/beta/EmailOnlySignupPage';
import { EmailSignupPage } from '@/pages/beta/EmailSignupPage';
import { EmailVerificationPage } from '@/pages/beta/EmailVerificationPage';
import { PasswordResetPage } from '@/pages/beta/PasswordResetPage';
import { PrivacyPolicyPage } from '@/pages/beta/PrivacyPolicyPage';
import { TermsPage } from '@/pages/beta/TermsPage';

// 문서 허브(RPL-633). DOCUMENT_HUB_OPEN과 같은 조건이지만 여기에 직접 써야 꺼진 빌드의 결과물에서 화면 코드가 통째로 빠진다.
const DocumentHub =
  import.meta.env.VITE_DEVAI_DOCUMENT_HUB_ENABLED === 'true'
    ? lazy(() => import('@/pages/document-hub/entry'))
    : null;

// 제품 라우트는 이 목록뿐이다. Starter 템플릿 경로(/:locale, /app/*)는 라우터에 두지 않는다.
// 템플릿 페이지 파일은 남겨 두되(후속 정리), 사용자에게 렌더되지 않는다.
export function AppRouter() {
  return (
    <Routes>
      <Route element={<BetaLayout />}>
        <Route index element={<BetaLandingPage />} />
        <Route path={BETA_ROUTE_PATHS.connect} element={<ConnectPage />} />
        <Route path={BETA_ROUTE_PATHS.guide} element={<GuidePage />} />
        {/* 옛 신청 주소. Open Beta는 신청이 필요 없으므로 접수를 다시 열지 않는 한 가입 화면으로 보낸다. */}
        <Route
          path={BETA_ROUTE_PATHS.beta}
          element={
            BETA_APPLICATION_AVAILABILITY === 'preparing' ? (
              <Navigate to={BETA_ROUTE_PATHS.signup} replace />
            ) : (
              <BetaApplyPage />
            )
          }
        />
        <Route path={BETA_ROUTE_PATHS.betaResult} element={<BetaResultPage />} />
        <Route path={BETA_ROUTE_PATHS.inviteHome} element={<InvitePage />} />
        <Route path={BETA_ROUTE_PATHS.login} element={<LoginPage />} />
        <Route path={BETA_ROUTE_PATHS.googleLoginComplete} element={<GoogleLoginCompletePage />} />
        <Route path={BETA_ROUTE_PATHS.googleSignupConfirm} element={<GoogleSignupConfirmPage />} />
        <Route
          path={BETA_ROUTE_PATHS.signup}
          element={EMAIL_SIGNUP_OPEN ? <EmailOnlySignupForm /> : <EmailSignupPage />}
        />
        <Route
          path={BETA_ROUTE_PATHS.signupCode}
          element={
            EMAIL_SIGNUP_OPEN ? (
              <EmailOnlySignupCodePage />
            ) : (
              <Navigate to={BETA_ROUTE_PATHS.signup} replace />
            )
          }
        />
        <Route path={BETA_ROUTE_PATHS.emailVerification} element={<EmailVerificationPage />} />
        <Route path={BETA_ROUTE_PATHS.passwordReset} element={<PasswordResetPage />} />
        <Route
          path={BETA_ROUTE_PATHS.privacy}
          element={<PrivacyPolicyPage emailOnly={EMAIL_SIGNUP_OPEN} />}
        />
        <Route path={BETA_ROUTE_PATHS.terms} element={<TermsPage />} />
        <Route
          path={BETA_LEGACY_ROUTE_PATHS.status}
          element={<Navigate to={buildConnectSectionPath('availability')} replace />}
        />
        <Route path={BETA_ROUTE_PATHS.oauthConsent} element={<OAuthConsentPage />} />
        <Route path={BETA_LEGACY_ROUTE_PATHS.oauthDisconnect} element={<DisconnectReturnPage />} />
        {DocumentHub ? (
          <Route
            path={`${DOCUMENT_HUB_PATHS.home}/*`}
            element={
              <Suspense fallback={null}>
                <DocumentHub />
              </Suspense>
            }
          />
        ) : null}
        <Route path="*" element={<BetaNotFoundPage />} />
      </Route>
    </Routes>
  );
}
