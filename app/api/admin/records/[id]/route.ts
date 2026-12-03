import { NextRequest, NextResponse } from 'next/server';
import { VALID_ID_REGEX } from '@/lib/glucose-utils';
import { verifyAdminBearerToken } from '@/lib/server/admin-auth';
import { adminHandleServerRecord, deleteServerRecord } from '@/lib/server/store';
import type { AdminHandleStatus } from '@/lib/types';

const VALID_ADMIN_STATUSES: AdminHandleStatus[] = ['pending', 'reviewed', 'flagged'];

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !VALID_ID_REGEX.test(id)) {
    return NextResponse.json({ error: '无效的记录 ID' }, { status: 400 });
  }

  try {
    const body = (await req.json()) as {
      adminStatus?: unknown;
      adminNote?: unknown;
    };

    const status =
      typeof body.adminStatus === 'string' &&
      VALID_ADMIN_STATUSES.includes(body.adminStatus as AdminHandleStatus)
        ? (body.adminStatus as AdminHandleStatus)
        : null;

    if (!status) {
      return NextResponse.json({ error: '无效的处理状态' }, { status: 400 });
    }

    const adminNote = typeof body.adminNote === 'string' ? body.adminNote : '';
    const updated = adminHandleServerRecord(id, status, adminNote);
    if (!updated) {
      return NextResponse.json({ error: '未找到对应血糖记录' }, { status: 404 });
    }

    return NextResponse.json({ record: updated });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !VALID_ID_REGEX.test(id)) {
    return NextResponse.json({ error: '无效的记录 ID' }, { status: 400 });
  }

  const removed = deleteServerRecord(id);
  if (!removed) {
    return NextResponse.json({ error: '未找到对应血糖记录' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
