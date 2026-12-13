import { NextRequest, NextResponse } from 'next/server';
import { Document, Packer, Paragraph, TextRun, ExternalHyperlink } from 'docx';
import { parseDecoyRequest } from '@/lib/generator';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const parsed = await parseDecoyRequest(request, 'confidential');
    if (!parsed.ok) return parsed.response;

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: 'CONFIDENTIAL DOCUMENT',
                  bold: true,
                  size: 48,
                }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: 'This document is highly classified and protected by enterprise encryption.',
                  size: 24,
                }),
              ],
              spacing: { after: 400 },
            }),
            new Paragraph({
              children: [
                new ExternalHyperlink({
                  children: [
                    new TextRun({
                      text: '▶ Click here to authenticate and decrypt document contents',
                      size: 28,
                      bold: true,
                      color: '0563C1',
                      underline: {},
                    }),
                  ],
                  link: parsed.data.canaryUrl,
                }),
              ],
            }),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);

    return new Response(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${parsed.data.safeFilename}.docx"`,
      },
    });
  } catch (error) {
    console.error('Docx generation error:', error);
    return NextResponse.json({ error: 'Failed to generate document' }, { status: 500 });
  }
}
