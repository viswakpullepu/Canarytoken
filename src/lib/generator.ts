import { NextRequest, NextResponse } from 'next/server';
import { normalizeHttpUrl, sanitizeFilename } from '@/lib/sanitize';

export interface DecoyRequestParams {
  tokenId: string;
  canaryUrl: string;
  safeFilename: string;
}

/**
 * Parses and validates decoy generator request bodies uniformly across generator endpoints.
 */
export async function parseDecoyRequest(
  request: NextRequest,
  defaultName: string
): Promise<{ ok: true; data: DecoyRequestParams } | { ok: false; response: NextResponse }> {
  const body = await request.json().catch(() => null);
  const tokenId = typeof body?.token_id === 'string' ? body.token_id.trim() : '';
  const normalizedHost = normalizeHttpUrl(body?.host);

  if (!tokenId || !normalizedHost) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Missing or invalid token_id / host' }, { status: 400 }),
    };
  }

  const baseHost = normalizedHost.replace(/\/+$/, '');
  const canaryUrl = `${baseHost}/file/${encodeURIComponent(tokenId)}`;
  const safeFilename = sanitizeFilename(body?.token_name, defaultName);

  return {
    ok: true,
    data: { tokenId, canaryUrl, safeFilename },
  };
}
