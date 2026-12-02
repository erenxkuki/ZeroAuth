import { NextResponse } from 'next/server';
import { DEFAULT_PLANS } from '@/lib/plans';

export async function GET() {
  return NextResponse.json({
    plans: DEFAULT_PLANS,
  });
}
