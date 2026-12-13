import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcrypt';
import { getAdminUsername, getAuthenticatedUser } from '@/lib/auth';
import { approveAccessRequest, deleteUser, getUserRecord, listAccessRequests, listUsers, updateAccessRequestStatus, upsertUser } from '@/lib/storage';

export const dynamic = 'force-dynamic';

async function requireAdmin() {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false as const, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  if (user.role !== 'admin') {
    return { ok: false as const, response: NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 }) };
  }
  return { ok: true as const, user };
}

export async function GET() {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const [users, requests] = await Promise.all([listUsers(), listAccessRequests()]);
    const safeRequests = requests.map(({ passwordHash: _ph, ...rest }) => rest);
    return NextResponse.json({ users, requests: safeRequests });
  } catch (err) {
    console.error('List users error:', err);
    return NextResponse.json({ error: 'Failed to load users' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const body = await request.json().catch(() => null);
    if (typeof body?.approveRequestId === 'string' && body.approveRequestId.trim()) {
      const approved = await approveAccessRequest(body.approveRequestId.trim());
      if (!approved) {
        return NextResponse.json({ error: 'Access request not found or missing credentials' }, { status: 404 });
      }
      return NextResponse.json({ success: true, user: approved }, { status: 201 });
    }
    if (typeof body?.rejectRequestId === 'string' && body.rejectRequestId.trim()) {
      await updateAccessRequestStatus(body.rejectRequestId.trim(), 'rejected');
      return NextResponse.json({ success: true });
    }

    const bodyUser = typeof body?.username === 'string' ? body.username.toLowerCase().trim() : '';
    const username = bodyUser;
    const password = typeof body?.password === 'string' ? body.password : '';
    const role = body?.role === 'admin' ? 'admin' : 'user';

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
      return NextResponse.json({ error: 'User already exists. Use edit to update password or role.' }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await upsertUser(username, passwordHash, role);
    if (typeof body?.requestId === 'string' && body.requestId.trim()) {
      await updateAccessRequestStatus(body.requestId.trim(), 'approved');
    }
    return NextResponse.json({ success: true, user: created }, { status: 201 });
  } catch (err) {
    console.error('Create user error:', err);
    return NextResponse.json({ error: 'Failed to create user' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const body = await request.json().catch(() => null);
    if (typeof body?.approveRequestId === 'string' && body.approveRequestId.trim()) {
      const approved = await approveAccessRequest(body.approveRequestId.trim());
      if (!approved) {
        return NextResponse.json({ error: 'Access request not found or missing credentials' }, { status: 404 });
      }
      return NextResponse.json({ success: true, user: approved }, { status: 201 });
    }
    if (typeof body?.rejectRequestId === 'string' && body.rejectRequestId.trim()) {
      await updateAccessRequestStatus(body.rejectRequestId.trim(), 'rejected');
      return NextResponse.json({ success: true });
    }

    const bodyUser = typeof body?.username === 'string' ? body.username.toLowerCase().trim() : '';
    const username = bodyUser;
    const password = typeof body?.password === 'string' ? body.password : '';
    const role = body?.role === 'admin' ? 'admin' : body?.role === 'user' ? 'user' : undefined;

    if (!username) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 });
    }

    const existing = await getUserRecord(username);
    if (!existing) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const primaryAdmin = getAdminUsername();
    const nextRole = username === primaryAdmin ? 'admin' : (role ?? existing.role);
    const nextHash = password ? await bcrypt.hash(password, 10) : existing.passwordHash;

    const updated = await upsertUser(username, nextHash, nextRole);
    return NextResponse.json({ success: true, user: updated });
  } catch (err) {
    console.error('Update user error:', err);
    return NextResponse.json({ error: 'Failed to update user' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const body = await request.json().catch(() => null);
    if (typeof body?.approveRequestId === 'string' && body.approveRequestId.trim()) {
      const approved = await approveAccessRequest(body.approveRequestId.trim());
      if (!approved) {
        return NextResponse.json({ error: 'Access request not found or missing credentials' }, { status: 404 });
      }
      return NextResponse.json({ success: true, user: approved }, { status: 201 });
    }
    if (typeof body?.rejectRequestId === 'string' && body.rejectRequestId.trim()) {
      await updateAccessRequestStatus(body.rejectRequestId.trim(), 'rejected');
      return NextResponse.json({ success: true });
    }

    const bodyUser = typeof body?.username === 'string' ? body.username.toLowerCase().trim() : '';
    const username = bodyUser;

    if (!username) {
      return NextResponse.json({ error: 'Username is required' }, { status: 400 });
    }
    if (username === auth.user.id || username === getAdminUsername()) {
      return NextResponse.json({ error: 'Cannot delete the active admin account' }, { status: 400 });
    }

    await deleteUser(username);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Delete user error:', err);
    return NextResponse.json({ error: 'Failed to delete user' }, { status: 500 });
  }
}
