import { NextRequest, NextResponse } from 'next/server';
import {
  callLlmImageGeneration,
  formatFriendlyLlmError,
  isSafeImageUrl,
} from '@/lib/server/llm-client';
import { getLatestMealPlan, getLlmConfig, saveLatestMealPlan } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  let mealType: 'breakfast' | 'lunch' | 'dinner' = 'lunch';

  try {
    const body = (await req.json()) as {
      mealType?: unknown;
      title?: unknown;
      ingredients?: unknown;
    };

    mealType =
      body.mealType === 'breakfast' || body.mealType === 'lunch' || body.mealType === 'dinner'
        ? body.mealType
        : 'lunch';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '健康控糖餐';
    const ingredientsList = Array.isArray(body.ingredients)
      ? body.ingredients
          .slice(0, 8)
          .filter((x): x is string => typeof x === 'string')
          .map((s) => s.trim())
          .filter(Boolean)
          .join('、')
      : '';

    const mealCN =
      mealType === 'breakfast' ? '早餐' : mealType === 'lunch' ? '午餐' : '晚餐';

    const prompt = `健康血糖管理中式${mealCN}：${title}，主要食材包含${
      ingredientsList || '杂粮主食、高纤维时蔬与优质蛋白'
    }。干净清爽的浅色木质餐桌，白瓷餐具定量分装，柔和自然日光俯拍，写实美食摄影，无文字水印`;

    const llmConfig = getLlmConfig();
    const result = await callLlmImageGeneration(llmConfig, prompt, { timeoutMs: 42000 });

    if (!isSafeImageUrl(result.imageUrl)) {
      throw new Error('生成的图片链接格式未通过安全校验');
    }

    const latest = getLatestMealPlan();
    if (latest) {
      const updatedPlan = {
        ...latest,
        meals: latest.meals.map((m) =>
          m.mealType === mealType
            ? { ...m, imageUrl: result.imageUrl, fallbackVisual: false }
            : m
        ),
      };
      saveLatestMealPlan(updatedPlan);
    }

    return NextResponse.json({
      ok: true,
      imageUrl: result.imageUrl,
      fallbackVisual: false,
      latencyMs: result.latencyMs,
    });
  } catch (error) {
    const friendly = formatFriendlyLlmError(error);
    const latest = getLatestMealPlan();
    if (latest) {
      const updatedPlan = {
        ...latest,
        meals: latest.meals.map((m) =>
          m.mealType === mealType ? { ...m, imageUrl: undefined, fallbackVisual: true } : m
        ),
      };
      saveLatestMealPlan(updatedPlan);
    }

    return NextResponse.json({
      ok: false,
      fallbackVisual: true,
      warning: `生图模型暂不可用（${friendly}），已为您切换本地膳食餐盘配比参考图。`,
    });
  }
}
