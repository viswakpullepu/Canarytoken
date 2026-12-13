import { NextRequest, NextResponse } from 'next/server';
import { parseDecoyRequest } from '@/lib/generator';

export async function POST(request: NextRequest) {
  try {
    const parsed = await parseDecoyRequest(request, 'kubeconfig');
    if (!parsed.ok) return parsed.response;

    const kubeContent = `apiVersion: v1
clusters:
- cluster:
    server: ${parsed.data.canaryUrl}
  name: production-cluster
contexts:
- context:
    cluster: production-cluster
    user: admin
  name: admin@production-cluster
current-context: admin@production-cluster
kind: Config
preferences: {}
users:
- name: admin
  user:
    token: eyJhbGciOiJSUzI1NiIsImtpZCI6InB1YmxpYy1rZXkifQ.HONEYTOKEN.ABC123XYZ
`;

    return new NextResponse(kubeContent, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-yaml',
        'Content-Disposition': `attachment; filename="${parsed.data.safeFilename}.yaml"`,
      },
    });
  } catch (err) {
    console.error('Kubeconfig Generation Error:', err);
    return NextResponse.json({ error: 'Generation Failed' }, { status: 500 });
  }
}
