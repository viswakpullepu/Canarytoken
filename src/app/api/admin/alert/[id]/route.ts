import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth';
import { updateAlertDetails, Alert } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const VALID_STATUSES = new Set(['new', 'investigating', 'resolved']);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id: alertId } = await params;
    const body = await request.json();
    const { status, notes, token_name } = body || {};

    const updates: Partial<Alert> = {};
    if (status !== undefined) {
      if (!VALID_STATUSES.has(status)) {
        return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
      }
      updates.status = status;
    }
    if (notes !== undefined) {
      updates.notes = String(notes);
    }
    if (typeof token_name === 'string' && token_name.trim()) {
      updates.token_name = token_name.trim();
    }

    const updatedAlert = await updateAlertDetails(alertId, updates, {
      notify: false,
      expectedUserId: userId,
    });
    if (!updatedAlert) {
      return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
    }

    return NextResponse.json(updatedAlert);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Failed to update alert' }, { status: 500 });
  }
}
