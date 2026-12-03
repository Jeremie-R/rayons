import type { ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useIsMobile } from '../lib/hooks'
import { ComposeProvider } from '../mail/Composer'
import { CommandBar } from './CommandBar'
import { GlobalShortcuts } from './GlobalShortcuts'
import { SyncStatus } from './SyncStatus'
import { CalendarIcon, InboxIcon, NoteIcon, ProjectsIcon, UserIcon } from './icons'
import { Logo } from './Logo'
import { tooltip, type IconComponent } from './ui'

const NAV: { to: string; label: string; icon: IconComponent; keys: string }[] = [
  { to: '/inbox', label: 'Inbox', icon: InboxIcon, keys: 'g i' },
  { to: '/calendar', label: 'Calendar', icon: CalendarIcon, keys: 'g c' },
  { to: '/projects', label: 'Projects', icon: ProjectsIcon, keys: 'g p' },
  { to: '/notes', label: 'Notes', icon: NoteIcon, keys: 'g n' },
]
const ACCOUNT = { to: '/you', label: 'You', icon: UserIcon, keys: 'g s' }

/** The Rayons logo as a nav icon: home. */
const HomeMark: IconComponent = ({ size = 20 }) => <Logo size={Number(size) + 8} />

/** Desktop: a 64px rail on the left. Phone: a tab bar at the bottom, hidden on detail screens. */
export function Shell({ banner }: { banner?: ReactNode }) {
  const mobile = useIsMobile()
  const { pathname } = useLocation()
  const detail = /^\/(inbox|projects|you)\/[^/]+/.test(pathname)

  return (
    <div className={`shell ${mobile ? 'shell--mobile' : ''} ${mobile && detail ? 'shell--detail' : ''}`}>
      {!mobile && (
        <nav className="rail" aria-label="Main">
          <NavLink to="/" end className="rail__home" aria-label="Home" {...tooltip('Home', 'g h')}>
            <Logo size={36} />
          </NavLink>
          {NAV.map((item) => (
            <RailLink key={item.to} {...item} />
          ))}
          <span className="rail__spacer" />
          <SyncStatus placement="rail" />
          <RailLink {...ACCOUNT} />
        </nav>
      )}
      <div className="shell__main">
        {banner}
        <ComposeProvider>
          <Outlet />
          <CommandBar />
        </ComposeProvider>
      </div>
      <GlobalShortcuts />
      {mobile && <SyncStatus placement="float" />}
      {mobile && !detail && (
        <nav className="tabbar" aria-label="Main">
          <div className="tabbar__bar">
            {/* Home (the logo) first; settings are on the home page, behind your picture. */}
            {[{ to: '/', label: 'Home', icon: HomeMark }, ...NAV].map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'} className={`tabbar__item ${to === '/' ? 'tabbar__item--home' : ''}`}>
                <Icon size={20} />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}

function RailLink({ to, label, icon: Icon, keys }: { to: string; label: string; icon: IconComponent; keys: string }) {
  return (
    <NavLink to={to} className="rail__item" aria-label={label} {...tooltip(label, keys)}>
      <Icon size={16} />
    </NavLink>
  )
}
