import { NextRequest, NextResponse } from 'next/server';
import { sanitizeTelemetryDetails } from '@/lib/sanitize';
import { updateAlertDetails } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown> = {};
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      const text = await request.text();
      body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    }

    const alertId = typeof body?.alert_id === 'string' ? body.alert_id.trim() : '';
    const cleanDetails = sanitizeTelemetryDetails(body?.details);

    if (!alertId || Object.keys(cleanDetails).length === 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    await updateAlertDetails(alertId, cleanDetails, { notify: true });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Failed to update alert details:', err);
    return NextResponse.json({ error: 'Failed to update alert details' }, { status: 500 });
  }
}
