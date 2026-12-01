import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import {
  buildWorkbookBufferFromState,
  loadBackendState,
  parseStateFromWorkbook,
  saveBackendState,
} from '@/lib/xlsxBackendStore';

export async function GET() {
  const state = await loadBackendState();
  const buffer = buildWorkbookBufferFromState(state);
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="sc_analytics_backend.xlsx"',
    },
  });
}

export async function POST(request: Request) {
  try {
    const arrayBuffer = await request.arrayBuffer();
    const wb = XLSX.read(arrayBuffer, { type: 'array' });
    const parsed = parseStateFromWorkbook(wb);
    const saved = await saveBackendState(parsed);
    return NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid Excel backend workbook' },
      { status: 400 }
    );
  }
}
