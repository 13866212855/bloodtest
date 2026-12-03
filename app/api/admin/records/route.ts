import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminBearerToken } from '@/lib/server/admin-auth';
import { listServerRecords } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }
  return NextResponse.json({ records: listServerRecords() });
}
