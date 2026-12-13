import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUserId } from '@/lib/auth';
import { normalizeHttpUrl } from '@/lib/sanitize';
import { getAlerts, createToken } from '@/lib/storage';

export const dynamic = 'force-dynamic';

const VALID_PAYLOAD_TYPES = new Set(['invisible', 'redirect', 'fake_login']);

export async function GET() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const alerts = await getAlerts(userId);
    return NextResponse.json(alerts);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const tokenName = typeof body?.token_name === 'string' ? body.token_name.trim() : '';
    const memo = typeof body?.memo === 'string' ? body.memo.trim() : '';
    const payloadType = VALID_PAYLOAD_TYPES.has(body?.payload_type) ? body.payload_type : 'invisible';

    if (!tokenName) {
      return NextResponse.json({ error: 'Asset target name is required' }, { status: 400 });
    }

    let redirectUrl = '';
    if (body?.redirect_url && String(body.redirect_url).trim()) {
      const normalized = normalizeHttpUrl(body.redirect_url);
      if (!normalized) {
        return NextResponse.json({ error: 'Invalid redirect URL (must be http or https)' }, { status: 400 });
      }
      redirectUrl = normalized;
    } else if (payloadType === 'redirect') {
      return NextResponse.json({ error: 'Redirect URL is required for redirect payloads' }, { status: 400 });
    }

    let maxTriggers: number | undefined;
    if (body?.max_triggers !== undefined && body.max_triggers !== '') {
      const parsed = Number(body.max_triggers);
      if (!Number.isInteger(parsed) || parsed < 1) {
        return NextResponse.json({ error: 'max_triggers must be a positive integer' }, { status: 400 });
      }
      maxTriggers = parsed;
    }

    let expiresAt: string | undefined;
    if (body?.expires_at) {
      const d = new Date(String(body.expires_at));
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: 'Invalid expires_at date' }, { status: 400 });
      }
      expiresAt = d.toISOString();
    }

    const tags = Array.isArray(body?.tags)
      ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 20)
      : [];

    const newToken = await createToken(
      userId,
      tokenName,
      memo,
      redirectUrl,
      payloadType,
      maxTriggers,
      expiresAt,
      tags
    );
    return NextResponse.json(newToken);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: 'Failed to create token' }, { status: 500 });
  }
}
