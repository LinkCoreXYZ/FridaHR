import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireStaffPage } from '@/lib/auth';
import { query } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const session = await requireStaffPage();
  let image: string | null = null;
  if (session.id) {
    const rows = await query<{ profile_picture: string }>(
      'SELECT profile_picture FROM employees WHERE id = $1',
      [session.id]
    );
    image = rows[0]?.profile_picture || null;
  }
  return (
    <AppShell role="staff" user={{ name: session.name || 'Team member', email: session.email, id: session.id, image }}>
      {children}
    </AppShell>
  );
}
