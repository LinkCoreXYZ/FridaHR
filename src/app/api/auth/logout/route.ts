import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/auth';
import { handleError } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
