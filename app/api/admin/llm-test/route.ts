import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminBearerToken } from '@/lib/server/admin-auth';
import {
  callLlmChatCompletion,
  callLlmImageGeneration,
  formatFriendlyLlmError,
  validateLlmBaseUrl,
} from '@/lib/server/llm-client';
import { getLlmConfig } from '@/lib/server/store';
import type { LlmConfig } from '@/lib/types';

export async function POST(req: NextRequest) {
  if (!verifyAdminBearerToken(req)) {
    return NextResponse.json({ error: '未授权访问' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      mode?: unknown;
      config?: Partial<{
        baseUrl: unknown;
        apiKey: unknown;
        textModel: unknown;
        imageModel: unknown;
      }>;
    };

    const mode = body.mode === 'image' ? 'image' : 'text';
    const stored = getLlmConfig();

    const candidateBaseUrl =
      typeof body.config?.baseUrl === 'string' && body.config.baseUrl.trim()
        ? body.config.baseUrl.trim()
        : stored.baseUrl;

    const urlCheck = validateLlmBaseUrl(candidateBaseUrl);
    if (!urlCheck.ok) {
      return NextResponse.json({ ok: false, error: urlCheck.error }, { status: 400 });
    }

    const effectiveConfig: LlmConfig = {
      baseUrl: urlCheck.url,
      apiKey:
        typeof body.config?.apiKey === 'string' && body.config.apiKey.trim()
          ? body.config.apiKey.trim()
          : stored.apiKey,
      textModel:
        typeof body.config?.textModel === 'string' && body.config.textModel.trim()
          ? body.config.textModel.trim()
          : stored.textModel,
      imageModel:
        typeof body.config?.imageModel === 'string' && body.config.imageModel.trim()
          ? body.config.imageModel.trim()
          : stored.imageModel,
      updatedAtMs: Date.now(),
    };

    if (mode === 'text') {
      const result = await callLlmChatCompletion(
        effectiveConfig,
        [
          {
            role: 'system',
            content: '你是血糖饮食管理助手，请用简短中文回复。',
          },
          {
            role: 'user',
            content: '请用一句话确认连接正常，并给出一条控糖饮食小贴士。',
          },
        ],
        { maxTokens: 180, temperature: 0.3, timeoutMs: 25000 }
      );
      return NextResponse.json({
        ok: true,
        mode: 'text',
        model: result.model,
        latencyMs: result.latencyMs,
        replyText: result.content,
      });
    }

    const imgResult = await callLlmImageGeneration(
      effectiveConfig,
      '一份适合血糖平稳控制的健康中式早餐，清蒸蛋羹配少量小米粥与清炒大白菜，自然光线俯拍，干净白瓷餐具，高清美食摄影',
      { timeoutMs: 45000 }
    );
    return NextResponse.json({
      ok: true,
      mode: 'image',
      model: effectiveConfig.imageModel,
      latencyMs: imgResult.latencyMs,
      imageUrl: imgResult.imageUrl,
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: formatFriendlyLlmError(error),
    });
  }
}
