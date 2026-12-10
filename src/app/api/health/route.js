import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function getHealthPayload() {
  return {
    status: 'ok',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  };
}

export async function GET() {
  return NextResponse.json(getHealthPayload(), {
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}

export async function HEAD() {
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store'
    }
  });
}

