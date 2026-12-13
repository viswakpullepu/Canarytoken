import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth';
import { updateAlertDetails } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const alertId = typeof body?.alert_id === 'string' ? body.alert_id.trim() : '';
    const newName = typeof body?.new_name === 'string' ? body.new_name.trim() : '';

    if (!alertId || !newName) {
      return NextResponse.json({ error: 'Missing alert_id or new_name' }, { status: 400 });
    }

    const updated = await updateAlertDetails(
      alertId,
      { token_name: newName },
      { notify: false, expectedUserId: userId }
    );
    if (!updated) {
      return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, alert: updated });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Failed to rename log' }, { status: 500 });
  }
}
