'use client';

import {
  CalendarDays,
  CalendarCheck2,
  Clock3,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
  Timer,
  UserRound,
  UsersRound,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Avatar } from '@/components/Avatar';
import { InstallButton } from '@/components/InstallButton';
import { Brand } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { cx } from '@/lib/client';
import type { Role } from '@/lib/auth';

type NavItem = { href: string; label: string; shortLabel?: string; icon: LucideIcon };

const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/profile', label: 'Profile', icon: UserRound },
  { href: '/admin/staff', label: 'Staff', icon: UsersRound },
  { href: '/admin/attendance', label: 'Attendance', shortLabel: 'Time', icon: Clock3 },
  { href: '/admin/leaves', label: 'Leave requests', shortLabel: 'Leaves', icon: CalendarCheck2 },
  { href: '/admin/payroll', label: 'Salary sheet', shortLabel: 'Salary', icon: WalletCards },
  { href: '/admin/admins', label: 'Admins', icon: ShieldCheck },
];

const STAFF_NAV: NavItem[] = [
  { href: '/staff', label: 'My day', icon: Timer },
  { href: '/staff/profile', label: 'Profile', icon: UserRound },
  { href: '/staff/attendance', label: 'Attendance', icon: CalendarDays },
  { href: '/staff/leave', label: 'Leave', icon: CalendarCheck2 },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/admin' || href === '/staff') return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  role,
  user,
  children,
}: {
  role: Role;
  user: { name: string; email: string; id?: number | null; image?: string | null };
  children: ReactNode;
}) {
  const pathname = usePathname();
  const nav = role === 'admin' ? ADMIN_NAV : STAFF_NAV;
  const [loggingOut, setLoggingOut] = useState(false);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.href = '/login';
    }
  }

  return (
    <div className="shell">
      {role === 'admin' ? (
        <style>{`
          @media (max-width: 960px) {
            .bottom-nav-admin .bottom-link { font-size: 9.5px; padding-left: 1px; padding-right: 1px; gap: 2px; }
            .bottom-nav-admin .bottom-icon { width: 34px; }
          }
        `}</style>
      ) : null}
      <aside className="sidebar">
        <div className="side-decor side-decor-one" aria-hidden="true" />
        <div className="side-decor side-decor-two" aria-hidden="true" />
        <div className="sidebar-inner">
          <Brand theme="dark" subtitle={role === 'admin' ? 'People operations' : 'Your work space'} />
          <p className="side-kicker">{role === 'admin' ? 'Manage' : 'My work'}</p>
          <nav className="side-nav" aria-label="Main navigation">
            {nav.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx('side-link', active && 'active')}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={19} strokeWidth={active ? 2.3 : 1.9} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="side-bottom">
            <InstallButton />
            <div className="side-user">
              <Avatar name={user.name} seed={user.id ?? user.email} src={user.image} size="sm" />
              <div className="side-user-text">
                <strong>{user.name}</strong>
                <span>{role === 'admin' ? 'Administrator' : 'Staff'}</span>
              </div>
              <button
                type="button"
                className="side-logout"
                onClick={logout}
                disabled={loggingOut}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <header className="mobile-top">
        <Brand />
        <div className="mobile-top-actions">
          <ThemeToggle compact />
          <InstallButton compact />
          <button
            type="button"
            className="icon-btn"
            onClick={logout}
            disabled={loggingOut}
            aria-label="Sign out"
          >
            <LogOut size={18} />
          </button>
          <Avatar name={user.name} seed={user.id ?? user.email} src={user.image} size="sm" />
        </div>
      </header>

      <main className="main">{children}</main>
      <div className="theme-floating">
        <ThemeToggle compact />
      </div>

      <nav className={cx('bottom-nav', role === 'admin' && 'bottom-nav-admin')} aria-label="Main navigation">
        {nav.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cx('bottom-link', active && 'active')}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-icon">
                <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
              </span>
              <span>{item.shortLabel || item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
