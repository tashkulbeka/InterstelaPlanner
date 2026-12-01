import { NextResponse } from 'next/server';
import { loadBackendState, saveBackendState } from '@/lib/xlsxBackendStore';

export async function GET() {
  const state = await loadBackendState();
  return NextResponse.json(state);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const saved = await saveBackendState(body);
    return NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save backend state' },
      { status: 400 }
    );
  }
}
