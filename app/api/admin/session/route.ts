import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminBearerToken } from '@/lib/server/admin-auth';

export async function GET(req: NextRequest) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ authenticated: false, error: '未授权或会话已过期' }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true });
}
