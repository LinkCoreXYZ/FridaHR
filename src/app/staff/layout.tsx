import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireStaffPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const session = await requireStaffPage();
  return (
    <AppShell role="staff" user={{ name: session.name || 'Team member', email: session.email, id: session.id }}>
      {children}
    </AppShell>
  );
}
