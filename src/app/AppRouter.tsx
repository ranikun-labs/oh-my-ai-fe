import { Navigate, Route, Routes } from 'react-router';

import { AppShell } from '@/components/layout/AppShell';
import { BetaLayout } from '@/components/layout/BetaLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { TabLayout } from '@/components/layout/TabLayout';
import {
  APP_BASE,
  APP_ROUTE_PATHS,
  BETA_LEGACY_ROUTE_PATHS,
  BETA_ROUTE_PATHS,
  buildConnectSectionPath,
  PUBLIC_ROUTE_PATHS,
  toRelativeUnder,
} from '@/constants/routes';
import { AppHomePage } from '@/pages/AppHomePage';
import { BetaApplyPage } from '@/pages/beta/BetaApplyPage';
import { BetaLandingPage } from '@/pages/beta/BetaLandingPage';
import { BetaResultPage } from '@/pages/beta/BetaResultPage';
import { ConnectPage } from '@/pages/beta/ConnectPage';
import { InvitePage } from '@/pages/beta/InvitePage';
import { LoginPage } from '@/pages/beta/LoginPage';
import { OAuthConsentPage } from '@/pages/beta/OAuthPages';
import { AppNotFoundPage } from '@/pages/AppNotFoundPage';
import { ItemDetailPage } from '@/pages/ItemDetailPage';
import { ItemsPage } from '@/pages/ItemsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { FeaturesPage } from '@/pages/public/FeaturesPage';
import { PublicHomePage } from '@/pages/public/PublicHomePage';
import { PublicNotFoundPage } from '@/pages/public/PublicNotFoundPage';

export function AppRouter() {
  return (
    <Routes>
      <Route element={<BetaLayout />}>
        <Route index element={<BetaLandingPage />} />
        <Route path={BETA_ROUTE_PATHS.connect} element={<ConnectPage />} />
        <Route path={BETA_ROUTE_PATHS.beta} element={<BetaApplyPage />} />
        <Route path={BETA_ROUTE_PATHS.betaResult} element={<BetaResultPage />} />
        <Route path={BETA_ROUTE_PATHS.inviteHome} element={<InvitePage />} />
        <Route path={BETA_ROUTE_PATHS.invite} element={<InvitePage />} />
        <Route path={BETA_ROUTE_PATHS.login} element={<LoginPage />} />
        <Route
          path={BETA_LEGACY_ROUTE_PATHS.status}
          element={<Navigate to={buildConnectSectionPath('availability')} replace />}
        />
        <Route path={BETA_ROUTE_PATHS.oauthConsent} element={<OAuthConsentPage />} />
        <Route
          path={BETA_LEGACY_ROUTE_PATHS.oauthDisconnect}
          element={<Navigate to={buildConnectSectionPath('disconnect')} replace />}
        />
      </Route>
      <Route path={PUBLIC_ROUTE_PATHS.localeHome} element={<PublicLayout />}>
        <Route index element={<PublicHomePage />} />
        <Route
          path={toRelativeUnder(PUBLIC_ROUTE_PATHS.localeHome, PUBLIC_ROUTE_PATHS.features)}
          element={<FeaturesPage />}
        />
        <Route path="*" element={<PublicNotFoundPage />} />
      </Route>
      <Route path={APP_BASE} element={<AppShell />}>
        <Route element={<TabLayout />}>
          <Route index element={<AppHomePage />} />
          <Route path={toRelativeUnder(APP_BASE, APP_ROUTE_PATHS.items)} element={<ItemsPage />} />
          <Route
            path={toRelativeUnder(APP_BASE, APP_ROUTE_PATHS.settings)}
            element={<SettingsPage />}
          />
          <Route
            path={toRelativeUnder(APP_BASE, APP_ROUTE_PATHS.itemDetail)}
            element={<ItemDetailPage />}
          />
        </Route>
        <Route path="*" element={<AppNotFoundPage />} />
      </Route>
      <Route path="*" element={<PublicNotFoundPage />} />
    </Routes>
  );
}
