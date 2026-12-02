import { NextResponse } from 'next/server';
import { collectLiveHealthSnapshot } from '@/lib/service-health';

export const dynamic = 'force-dynamic';

export async function GET() {
  const snapshot = collectLiveHealthSnapshot();
  return NextResponse.json(snapshot, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
