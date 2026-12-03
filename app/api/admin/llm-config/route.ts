import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminBearerToken } from '@/lib/server/admin-auth';
import { validateLlmBaseUrl } from '@/lib/server/llm-client';
import { getLlmConfig, updateLlmConfig } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }
  return NextResponse.json({ config: getLlmConfig() });
}

export async function PUT(req: NextRequest) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      baseUrl?: unknown;
      apiKey?: unknown;
      textModel?: unknown;
      imageModel?: unknown;
    };

    const rawBaseUrl = typeof body.baseUrl === 'string' ? body.baseUrl : '';
    const urlCheck = validateLlmBaseUrl(rawBaseUrl);
    if (!urlCheck.ok) {
      return NextResponse.json({ error: urlCheck.error }, { status: 400 });
    }

    const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const textModel = typeof body.textModel === 'string' ? body.textModel.trim() : '';
    const imageModel = typeof body.imageModel === 'string' ? body.imageModel.trim() : '';

    if (!apiKey || apiKey.length > 300) {
      return NextResponse.json({ error: 'API Key 不能为空且长度需在 300 字符以内' }, { status: 400 });
    }
    if (!textModel || textModel.length > 120) {
      return NextResponse.json({ error: '文本模型名称无效' }, { status: 400 });
    }
    if (!imageModel || imageModel.length > 120) {
      return NextResponse.json({ error: '图片模型名称无效' }, { status: 400 });
    }

    const updated = updateLlmConfig({
      baseUrl: urlCheck.url,
      apiKey,
      textModel,
      imageModel,
    });

    return NextResponse.json({ config: updated });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}
