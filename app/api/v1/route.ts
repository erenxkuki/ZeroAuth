import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    {
      service: 'ZeroAuth Roblox & Luau Verification API',
      domain: 'api.zeroauth.qd.je',
      status: 'operational',
      endpoints: {
        health: '/api/v1/health',
        verify: '/api/v1/verify',
        redeem: '/api/v1/redeem',
        challenge: '/api/v1/challenge',
        scripts: '/api/v1/scripts/{scriptId}',
        loader: '/api/v1/loader',
        deploy: '/api/v1/deploy',
        bot: '/api/v1/bot',
        sessions: '/api/v1/sessions',
      },
      links: {
        console: 'https://zeroauth.qd.je/dashboard',
        keySystem: 'https://key.zeroauth.qd.je',
        docs: 'https://docs.zeroauth.qd.je',
        status: 'https://status.zeroauth.qd.je',
      },
    },
    { status: 200 }
  );
}
