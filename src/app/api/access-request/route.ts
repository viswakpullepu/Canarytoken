import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcrypt';
import { createAccessRequest, getUserRecord } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === 'string' ? body.username.toLowerCase().trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

    if (!username || !/^[a-z0-9._-]{2,40}$/.test(username)) {
      return NextResponse.json(
        { error: 'Username must be 2-40 characters (letters, numbers, ., _, -)' },
        { status: 400 }
      );
    }
    if (password.length < 4) {
      return NextResponse.json({ error: 'Password must be at least 4 characters' }, { status: 400 });
    }

    const existing = await getUserRecord(username);
    if (existing) {
      return NextResponse.json({ error: 'Account already exists. Try signing in.' }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await createAccessRequest(username, passwordHash, reason || 'Access requested from login page');
    return NextResponse.json({ success: true, request: created }, { status: 201 });
  } catch (err) {
    console.error('Access request error:', err);
    return NextResponse.json({ error: 'Failed to submit access request' }, { status: 500 });
  }
}
