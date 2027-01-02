import { BookOpen, CircleHelp, Link2, Settings } from 'lucide-react';
import { NavLink } from 'react-router';

import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';

const items = [
  { to: DOCUMENT_HUB_PATHS.home, label: '문서 허브', Icon: BookOpen },
  { to: BETA_ROUTE_PATHS.connect, label: 'AI 연결', Icon: Link2 },
  { to: BETA_ROUTE_PATHS.guide, label: '지원', Icon: CircleHelp },
  { to: BETA_ROUTE_PATHS.settings, label: '설정', Icon: Settings },
];

export function WorkspaceNav() {
  return (
    <nav className="workspace-nav" aria-label="작업 공간">
      {items.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to}>
          <Icon aria-hidden="true" size={20} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
