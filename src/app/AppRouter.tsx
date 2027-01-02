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
import { FeaturesPage } from '@/pages/beta/FeaturesPage';
import { GuidePage } from '@/pages/beta/GuidePage';
import { InvitePage } from '@/pages/beta/InvitePage';
import { LoginPage } from '@/pages/beta/LoginPage';
import { GoogleLoginCompletePage } from '@/pages/beta/GoogleLoginCompletePage';
import { GoogleSignupConfirmPage } from '@/pages/beta/GoogleSignupConfirmPage';
import { OAuthConsentPage } from '@/pages/beta/OAuthPages';
import { SERVICE_OPEN } from '@/constants/service-open';
import { EmailOnlySignupCodePage, EmailOnlySignupForm } from '@/pages/beta/EmailOnlySignupPage';
import { SignupClosedPage } from '@/pages/beta/SignupClosedPage';
import { EmailVerificationPage } from '@/pages/beta/EmailVerificationPage';
import { PasswordResetPage } from '@/pages/beta/PasswordResetPage';
import { PrivacyPolicyPage } from '@/pages/beta/PrivacyPolicyPage';
import { SettingsPage } from '@/pages/beta/SettingsPage';
import { TermsPage } from '@/pages/beta/TermsPage';

// 문서 허브(RPL-633). 빌드 조건이 아니면 화면 코드가 결과물에서 빠진다. 실행 시각이 시행 전이면 주소는 404이고 허브 API를 부르지 않는다.
const DocumentHub =
  import.meta.env.DOCUMENT_HUB_OPEN === 'true'
    ? lazy(() => import('@/pages/document-hub/entry'))
    : null;

// 제품 라우트는 이 목록뿐이다. Starter 템플릿 경로(/:locale, /app/*)는 라우터에 두지 않는다.
// 템플릿 페이지 파일은 남겨 두되(후속 정리), 사용자에게 렌더되지 않는다.
export function AppRouter() {
  return (
    <Routes>
      <Route element={<BetaLayout />}>
        <Route index element={<BetaLandingPage />} />
        <Route path={BETA_ROUTE_PATHS.features} element={<FeaturesPage />} />
        <Route path={BETA_ROUTE_PATHS.connect} element={<ConnectPage />} />
        <Route path={BETA_ROUTE_PATHS.guide} element={<GuidePage />} />
        <Route path={BETA_ROUTE_PATHS.settings} element={<SettingsPage />} />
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
          element={SERVICE_OPEN ? <EmailOnlySignupForm /> : <SignupClosedPage />}
        />
        <Route
          path={BETA_ROUTE_PATHS.signupCode}
          element={
            SERVICE_OPEN ? (
              <EmailOnlySignupCodePage />
            ) : (
              <Navigate to={BETA_ROUTE_PATHS.signup} replace />
            )
          }
        />
        <Route path={BETA_ROUTE_PATHS.emailVerification} element={<EmailVerificationPage />} />
        <Route path={BETA_ROUTE_PATHS.passwordReset} element={<PasswordResetPage />} />
        <Route path={BETA_ROUTE_PATHS.privacy} element={<PrivacyPolicyPage />} />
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
