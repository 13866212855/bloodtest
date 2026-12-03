import { NextRequest, NextResponse } from 'next/server';
import { generateDailyMealPlan } from '@/lib/server/meal-planner';
import {
  getLatestMealPlan,
  getLlmConfig,
  getPantryIngredients,
  saveLatestMealPlan,
} from '@/lib/server/store';

export async function GET() {
  return NextResponse.json({ plan: getLatestMealPlan() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      avgMmol?: unknown;
      fastingHigh?: unknown;
      postMealHigh?: unknown;
      highPct?: unknown;
      activityLevel?: unknown;
      dietaryNote?: unknown;
      prioritizePantry?: unknown;
      regenerateMealType?: unknown;
    };

    const pantry = getPantryIngredients();
    const llmConfig = getLlmConfig();
    const existingPlan = getLatestMealPlan();

    const avgMmol =
      typeof body.avgMmol === 'number' && Number.isFinite(body.avgMmol)
        ? body.avgMmol
        : null;

    const activityLevel =
      body.activityLevel === 'sedentary' || body.activityLevel === 'moderate'
        ? body.activityLevel
        : 'light';

    const regenerateMealType =
      body.regenerateMealType === 'breakfast' ||
      body.regenerateMealType === 'lunch' ||
      body.regenerateMealType === 'dinner'
        ? body.regenerateMealType
        : undefined;

    const result = await generateDailyMealPlan(llmConfig, {
      pantry,
      avgMmol,
      fastingHigh:
        typeof body.fastingHigh === 'number' && Number.isFinite(body.fastingHigh)
          ? body.fastingHigh
          : 6.1,
      postMealHigh:
        typeof body.postMealHigh === 'number' && Number.isFinite(body.postMealHigh)
          ? body.postMealHigh
          : 7.8,
      highPct:
        typeof body.highPct === 'number' && Number.isFinite(body.highPct)
          ? body.highPct
          : 0,
      activityLevel,
      dietaryNote: typeof body.dietaryNote === 'string' ? body.dietaryNote.slice(0, 120) : '',
      prioritizePantry: body.prioritizePantry !== false,
      regenerateMealType,
      existingPlan,
    });

    const saved = saveLatestMealPlan(result.plan);
    return NextResponse.json({
      plan: saved,
      warning: result.warning ?? null,
    });
  } catch {
    return NextResponse.json({ error: '生成三餐方案时发生错误' }, { status: 400 });
  }
}
