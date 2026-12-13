import { NextRequest } from 'next/server';
import { handleCanaryTrigger } from '@/lib/canary-handler';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; slug: string[] }> }
) {
  const { id } = await params;
  return handleCanaryTrigger(request, id);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; slug: string[] }> }
) {
  const { id } = await params;
  return handleCanaryTrigger(request, id);
}
