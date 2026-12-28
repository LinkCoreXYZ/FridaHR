import type { Metadata } from 'next';
import { CalendarCheck2, Coffee, ShieldCheck, WalletCards } from 'lucide-react';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { LoginForm } from '@/components/LoginForm';
import { getSession, isAdminAccountActive } from '@/lib/auth';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    let canContinue = true;
    if (session.role === 'admin') {
      try {
        canContinue = await isAdminAccountActive(session.email);
      } catch {
        canContinue = false;
      }
    }
    if (canContinue) redirect(session.role === 'admin' ? '/admin' : '/staff');
  }

  return (
    <main className="login-page">
      <div className="theme-floating">
        <ThemeToggle compact />
      </div>
      <style>{`
        .login-card {
          width: 100%;
          max-width: 430px;
          padding: 34px;
          border: 1px solid var(--line);
          border-radius: 26px;
          background: var(--card);
          box-shadow: 0 24px 60px -34px rgba(20, 35, 63, 0.35);
          backdrop-filter: blur(8px);
        }
        .login-copyright a {
          color: var(--blue-dark);
          font-weight: 700;
          text-decoration: none;
        }
        .login-copyright a:hover {
          color: var(--blue);
          text-decoration: underline;
        }
        .login-copyright a.credit-dev,
        .login-copyright a.credit-dev:hover {
          color: inherit;
          font-weight: inherit;
          text-decoration: none;
          background: none;
        }
        .showcase-copy p.showcase-tagline {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 24px;
          color: rgba(236, 241, 252, 0.82);
          font-size: clamp(17px, 1.7vw, 21px);
          line-height: 1.4;
        }
        .showcase-tagline svg {
          flex: none;
          width: 1.3em;
          height: 1.3em;
          color: #ff9fa3;
        }
        .login-card .login-form {
          margin-top: 26px;
        }
        @media (max-width: 1000px) {
          .showcase-copy p.showcase-tagline {
            margin-top: 16px;
            font-size: 15px;
          }
        }
        @media (max-width: 560px) {
          .showcase-copy p.showcase-tagline {
            margin-top: 12px;
            font-size: 14px;
          }
        }
      `}</style>
      <section className="login-showcase">
        <div className="showcase-orbit orbit-one" aria-hidden="true" />
        <div className="showcase-orbit orbit-two" aria-hidden="true" />
        <div className="showcase-dots" aria-hidden="true" />
        <div className="showcase-inner">
          <Brand theme="dark" large />
          <div className="showcase-copy">
            <span className="showcase-pill">People operations, made simple</span>
            <p className="showcase-tagline">
              <ShieldCheck size={26} /> Private workspace for the Frida Familia team
            </p>
          </div>

          <ul className="showcase-features">
            <li>
              <span className="feature-icon">
                <Coffee size={19} />
              </span>
              <div>
                <strong>One-tap time clock</strong>
                <span>Clock in, take a break, and clock out from any phone.</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <CalendarCheck2 size={19} />
              </span>
              <div>
                <strong>Leave without the back-and-forth</strong>
                <span>Staff send requests. Admin approves them in one click.</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <WalletCards size={19} />
              </span>
              <div>
                <strong>Salary sheet in seconds</strong>
                <span>Attendance becomes a clear, ready-to-save monthly sheet.</span>
              </div>
            </li>
          </ul>

        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-mobile-brand">
            <Brand subtitle="People operations" />
          </div>
          <p className="eyebrow">Welcome back</p>
          <h2>Sign in to your workspace</h2>
          <LoginForm />
        </div>
        <p className="login-copyright">
          <a href="https://frida.fashion" target="_blank" rel="noreferrer">Frida Familia</a>
          {' · '}Developed by{' '}
          <a className="credit-dev" href="https://tasmon.eu.org" target="_blank" rel="noreferrer">Tasmon Islam</a>
        </p>
      </section>
    </main>
  );
}
