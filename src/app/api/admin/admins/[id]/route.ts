import { NextResponse } from 'next/server';
import {
  deleteAdminAccount,
  getAdminAccountById,
} from '@/lib/admin-accounts';
import { requireAdminApi } from '@/lib/api-auth';
import { normalizeEmail } from '@/lib/auth';
import { handleError, HttpError, parseId } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAdminApi();
    const { id: rawId } = await context.params;
    const id = parseId(rawId);

    const existing = await getAdminAccountById(id);
    if (!existing) throw new HttpError('That admin was not found.', 404);

    if (normalizeEmail(existing.email) === normalizeEmail(session.email)) {
      throw new HttpError('You cannot remove your own admin account.', 400);
    }

    await deleteAdminAccount(id);
    return NextResponse.json({ ok: true, message: `${existing.name}’s admin access was removed.` });
  } catch (error) {
    return handleError(error);
  }
}
