import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { requireAdminPage } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminPage();
  return (
    <AppShell role="admin" user={{ name: session.name || 'Admin', email: session.email }}>
      {children}
    </AppShell>
  );
}
