import { NextRequest, NextResponse } from 'next/server';
import { signAdminToken, verifyAdminCredentials } from '@/lib/server/admin-auth';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { username?: unknown; password?: unknown };
    const username = typeof body.username === 'string' ? body.username : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username.trim() || !password) {
      return NextResponse.json(
        { error: '请输入账号和密码' },
        { status: 400 }
      );
    }

    if (!verifyAdminCredentials(username, password)) {
      return NextResponse.json(
        { error: '账号或密码不正确' },
        { status: 401 }
      );
    }

    const { token, expiresAtMs } = signAdminToken(username.trim());
    return NextResponse.json({ token, expiresAtMs });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}
