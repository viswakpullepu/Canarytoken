import { NextRequest, NextResponse } from 'next/server';
import { parseDecoyRequest } from '@/lib/generator';

export async function POST(request: NextRequest) {
  try {
    const parsed = await parseDecoyRequest(request, 'credentials');
    if (!parsed.ok) return parsed.response;

    const awsContent = `[default]
aws_access_key_id = AKIAIOSFODNN7EXAMPLE
aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY

[production]
aws_access_key_id = AKIAHONEYTOKENEXAMPLE
aws_secret_access_key = ${parsed.data.canaryUrl}
region = us-east-1
`;

    return new NextResponse(awsContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain',
        'Content-Disposition': 'attachment; filename="credentials"',
      },
    });
  } catch (err) {
    console.error('AWS Config Generation Error:', err);
    return NextResponse.json({ error: 'Generation Failed' }, { status: 500 });
  }
}
