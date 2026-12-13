import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth';
import { normalizeHttpUrl } from '@/lib/sanitize';
import { getSettings, setSettings } from '@/lib/storage';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const settings = await getSettings(userId);
    return NextResponse.json(settings);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const payload: Record<string, string> = {};

    if (body?.discord_webhook !== undefined) {
      const raw = String(body.discord_webhook).trim();
      if (raw) {
        const normalized = normalizeHttpUrl(raw);
        if (!normalized) {
          return NextResponse.json({ error: 'Invalid Discord webhook URL' }, { status: 400 });
        }
        payload.discord_webhook = normalized;
      } else {
        payload.discord_webhook = '';
      }
    }

    const updated = await setSettings(userId, payload);
    return NextResponse.json({ success: true, settings: updated });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
