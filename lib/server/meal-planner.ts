import type {
  DailyMealPlan,
  LlmConfig,
  MealIngredientItem,
  PantryIngredient,
  SingleMealPlan,
} from '@/lib/types';
import { callLlmChatCompletion } from './llm-client';

export interface MealPlanRequestOptions {
  pantry: PantryIngredient[];
  avgMmol?: number | null;
  fastingHigh?: number;
  postMealHigh?: number;
  highPct?: number;
  activityLevel?: 'sedentary' | 'light' | 'moderate';
  dietaryNote?: string;
  prioritizePantry?: boolean;
  regenerateMealType?: 'breakfast' | 'lunch' | 'dinner';
  existingPlan?: DailyMealPlan | null;
}

const VALID_MEAL_TYPES: SingleMealPlan['mealType'][] = ['breakfast', 'lunch', 'dinner'];

function sanitizeWeight(val: unknown, fallback = 100): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.min(1000, Math.max(5, Math.round(num)));
}

function normalizeIngredients(
  rawList: unknown,
  pantryNames: Set<string>
): MealIngredientItem[] {
  if (!Array.isArray(rawList)) return [];
  const items: MealIngredientItem[] = [];
  for (const item of rawList.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 40) : '';
    if (!name) continue;
    const weightGrams = sanitizeWeight(obj.weightGrams, 80);
    const amountLabel =
      typeof obj.amountLabel === 'string' && obj.amountLabel.trim()
        ? obj.amountLabel.trim().slice(0, 30)
        : `${weightGrams}g`;
    const matchedPantry =
      Boolean(obj.fromPantry) ||
      Array.from(pantryNames).some((p) => p.includes(name) || name.includes(p));
    items.push({
      name,
      weightGrams,
      amountLabel,
      fromPantry: matchedPantry,
    });
  }
  return items;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function buildFallbackMealPlan(opts: MealPlanRequestOptions): DailyMealPlan {
  const pantryNames = new Set(opts.pantry.map((p) => p.name));
  const has = (kw: string) => Array.from(pantryNames).some((n) => n.includes(kw));

  const elevatedGlycemia =
    (typeof opts.avgMmol === 'number' && opts.avgMmol > 7.4) ||
    (typeof opts.highPct === 'number' && opts.highPct >= 25);

  const carbScale = elevatedGlycemia ? 0.85 : opts.activityLevel === 'moderate' ? 1.1 : 1.0;
  const scaleG = (g: number) => Math.max(15, Math.round((g * carbScale) / 5) * 5);

  const milletName = has('小米') ? '小米' : has('燕麦') ? '燕麦片' : '杂粮米';
  const breakfast: SingleMealPlan = {
    mealType: 'breakfast',
    title: has('小米')
      ? '小米二米杂粮粥配水煮蛋与蒜蓉大白菜'
      : has('燕麦')
      ? '纯燕麦牛奶配水煮蛋与清烫蔬菜'
      : '杂粮主食配双蛋白与鲜蔬',
    targetTime: '07:30 - 08:15',
    estimatedCarbsG: scaleG(36),
    estimatedKcal: 360,
    glycemicImpact: elevatedGlycemia ? '低升糖 · 控主食比例' : '平稳缓释',
    ingredients: [
      {
        name: milletName,
        weightGrams: scaleG(30),
        amountLabel: `干重约 ${scaleG(30)}g（熬煮不过度软烂）`,
        fromPantry: has('小米') || has('燕麦'),
      },
      ...(has('燕麦') && milletName !== '燕麦片'
        ? [
            {
              name: '燕麦片',
              weightGrams: 15,
              amountLabel: '15g 混煮增纤',
              fromPantry: true,
            },
          ]
        : [
            {
              name: '藜麦/黑米',
              weightGrams: 15,
              amountLabel: '15g 混煮降 GI',
              fromPantry: has('藜麦') || has('黑米') || has('糙米'),
            },
          ]),
      {
        name: '鸡蛋',
        weightGrams: 60,
        amountLabel: '1 个（约 60g）',
        fromPantry: has('鸡蛋'),
      },
      {
        name: has('大白菜') ? '大白菜' : has('菠菜') ? '菠菜' : '时令绿叶菜',
        weightGrams: 150,
        amountLabel: '150g 少油清炒或白灼',
        fromPantry: has('大白菜') || has('菠菜'),
      },
      {
        name: has('牛奶') ? '纯牛奶' : '无糖豆浆',
        weightGrams: 200,
        amountLabel: '200ml',
        fromPantry: has('牛奶') || has('豆浆'),
      },
    ],
    cookingTips:
      '小米粥不宜熬得过于糊化，加入少量燕麦或杂豆可明显降低餐后血糖峰值；绿叶菜使用 5g 植物油快炒。',
    eatingOrderTip: '先吃白灼/清炒蔬菜与水煮蛋，最后再少量喝杂粮粥，避免空腹直接喝粥。',
  };

  const lunchProtein = has('鸡胸肉')
    ? '鸡胸肉'
    : has('虾')
    ? '鲜虾仁'
    : has('鱼')
    ? '清蒸鱼肉'
    : '瘦肉/禽肉';
  const lunchVegA = has('西红柿') ? '西红柿' : has('西兰花') ? '西兰花' : '时蔬';
  const lunchVegB = has('黄瓜') ? '黄瓜' : has('大白菜') ? '大白菜' : '绿叶青菜';

  const lunch: SingleMealPlan = {
    mealType: 'lunch',
    title: `${lunchVegA}烩${has('嫩豆腐') || has('豆腐') ? '嫩豆腐' : '配菜'} + 香煎${lunchProtein} + 杂粮饭`,
    targetTime: '12:00 - 12:45',
    estimatedCarbsG: scaleG(48),
    estimatedKcal: 510,
    glycemicImpact: '低升糖负荷 · 饱腹持久',
    ingredients: [
      {
        name: lunchProtein,
        weightGrams: 120,
        amountLabel: '120g 少油煎烤或清蒸',
        fromPantry: has('鸡胸肉') || has('虾') || has('鱼'),
      },
      {
        name: has('嫩豆腐') ? '嫩豆腐' : '豆制品',
        weightGrams: 120,
        amountLabel: '120g',
        fromPantry: has('豆腐'),
      },
      {
        name: lunchVegA,
        weightGrams: 160,
        amountLabel: '160g',
        fromPantry: has('西红柿') || has('西兰花'),
      },
      {
        name: lunchVegB,
        weightGrams: 150,
        amountLabel: '150g',
        fromPantry: has('黄瓜') || has('大白菜'),
      },
      {
        name: has('糙米') ? '糙米/杂粮饭' : '二米饭（糙米+大米）',
        weightGrams: scaleG(120),
        amountLabel: `熟重 ${scaleG(120)}g`,
        fromPantry: has('糙米') || has('大米'),
      },
    ],
    cookingTips:
      '肉类切薄片用少量生抽、黑胡椒腌制后少油快煎；番茄与豆腐炖煮无需额外勾芡或加糖。',
    eatingOrderTip: '先吃 150g 蔬菜垫底，再吃鸡肉与豆腐蛋白，最后细嚼慢咽吃杂粮饭。',
  };

  const dinner: SingleMealPlan = {
    mealType: 'dinner',
    title: `${has('大白菜') ? '大白菜' : '时令青菜'}豆腐蛋花汤 + 凉拌${has('黄瓜') ? '黄瓜' : '脆蔬'} + 小份粗粮`,
    targetTime: '18:00 - 18:45',
    estimatedCarbsG: scaleG(32),
    estimatedKcal: 350,
    glycemicImpact: '轻量低脂 · 护佑夜间空腹血糖',
    ingredients: [
      {
        name: has('大白菜') ? '大白菜' : '绿叶菜',
        weightGrams: 200,
        amountLabel: '200g 切丝煮汤',
        fromPantry: has('大白菜'),
      },
      {
        name: has('嫩豆腐') ? '嫩豆腐' : '北豆腐',
        weightGrams: 100,
        amountLabel: '100g 切块',
        fromPantry: has('豆腐'),
      },
      {
        name: '鸡蛋',
        weightGrams: 60,
        amountLabel: '1 个打散蛋花',
        fromPantry: has('鸡蛋'),
      },
      {
        name: has('黄瓜') ? '黄瓜' : '木耳/芹菜',
        weightGrams: 130,
        amountLabel: '130g 少盐醋凉拌',
        fromPantry: has('黄瓜'),
      },
      {
        name: has('小米') ? '小米杂粮干饭/蒸红薯' : '杂粮小馒头/糙米饭',
        weightGrams: scaleG(85),
        amountLabel: `熟重约 ${scaleG(85)}g`,
        fromPantry: has('小米') || has('红薯') || has('玉米'),
      },
    ],
    cookingTips:
      '晚餐以高纤维、清淡少油为主，避免睡前碳水过多导致次日空腹血糖偏高；汤品不勾淀粉。',
    eatingOrderTip: '先吃凉拌菜与蔬菜豆腐，再喝清淡汤水与主食；餐后 30 分钟散步 15–20 分钟。',
  };

  let meals = [breakfast, lunch, dinner];
  if (opts.regenerateMealType && opts.existingPlan?.meals?.length === 3) {
    const replacement = meals.find((m) => m.mealType === opts.regenerateMealType);
    if (replacement) {
      meals = opts.existingPlan.meals.map((m) =>
        m.mealType === opts.regenerateMealType ? replacement : m
      );
    }
  }

  const pantryCount = opts.pantry.length;
  return {
    id: `plan_${Date.now().toString(36)}`,
    generatedAtMs: Date.now(),
    summaryNote: elevatedGlycemia
      ? `结合您近期平均血糖偏高情况与自家 ${pantryCount} 种常备食材，今日方案适度收紧精制主食克重，优先搭配高纤维蔬菜与优质蛋白以平稳餐后曲线。`
      : `已优先调用您「个人设置」中的 ${pantryCount} 种自家常备食材（如${opts.pantry
          .slice(0, 3)
          .map((i) => i.name)
          .join('、')}），均衡分配全天早中晚三餐碳水与蛋白克重。`,
    basedOnAvgMmol: opts.avgMmol ?? null,
    meals,
    source: 'fallback',
  };
}

export async function generateDailyMealPlan(
  llmConfig: LlmConfig,
  opts: MealPlanRequestOptions
): Promise<{ plan: DailyMealPlan; warning?: string }> {
  const pantryNames = new Set(opts.pantry.map((p) => p.name));
  const pantryListText =
    opts.pantry.length > 0
      ? opts.pantry.map((p) => `${p.name}(${p.amountText || '家中常备'})`).join('、')
      : '暂无标注库存，请按常见健康家庭食材推荐';

  const targetSummary = `空腹目标≤${opts.fastingHigh ?? 6.1} mmol/L，餐后2h目标≤${
    opts.postMealHigh ?? 7.8
  } mmol/L`;
  const glucoseSummary =
    typeof opts.avgMmol === 'number'
      ? `近期平均血糖 ${opts.avgMmol.toFixed(1)} mmol/L，偏高/过高占比 ${opts.highPct ?? 0}%`
      : '暂无足够近期血糖均值，请按平稳控糖标准设计';

  const activityText =
    opts.activityLevel === 'moderate'
      ? '中等体力活动'
      : opts.activityLevel === 'sedentary'
      ? '久坐少动'
      : '日常轻度活动';

  const mealScopeInstruction = opts.regenerateMealType
    ? `请重点重新设计 "${opts.regenerateMealType}" 这一餐（其它餐次仍保留 JSON 结构占位即可），提供不同于常规的新组合。`
    : '请同时生成 breakfast（早餐）、lunch（午餐）、dinner（晚餐）完整三餐。';

  const systemPrompt = `你是一位资深中国临床营养师，擅长为血糖管理用户制定每日三餐食谱。
请严格输出合法的 JSON 对象，不要包含任何多余说明文字或非 JSON 内容。
JSON 结构要求如下：
{
  "summaryNote": "2句以内的今日配餐总体建议（中文）",
  "meals": [
    {
      "mealType": "breakfast" | "lunch" | "dinner",
      "title": "菜品组合名称",
      "targetTime": "建议用餐时间，如 07:30 - 08:15",
      "estimatedCarbsG": 38,
      "estimatedKcal": 380,
      "glycemicImpact": "4-10字升糖评估",
      "ingredients": [
        { "name": "食材名称", "weightGrams": 120, "amountLabel": "120g（约1小碗）", "fromPantry": true }
      ],
      "cookingTips": "简明烹饪控油控糖技巧",
      "eatingOrderTip": "进餐顺序建议"
    }
  ]
}
约束：
1. 必须优先使用用户自家常备食材，并在对应食材将 fromPantry 设为 true；如自家库存缺少蛋白质或蔬菜，可补充 1-2 种常见配菜（fromPantry 设为 false）。
2. 每种食材都必须给出精确且合理的克重 weightGrams（整数克）和直观分量描述 amountLabel。
3. 严格控制精制碳水，突出粗细搭配、高纤维蔬菜与优质蛋白。`;

  const userPrompt = `用户信息：
- ${glucoseSummary}
- ${targetSummary}
- 活动量：${activityText}
- 饮食偏好/忌口：${opts.dietaryNote?.trim() || '无特殊忌口，家常口味'}
- 优先使用自家食材：${opts.prioritizePantry === false ? '均衡搭配即可' : '强优先使用自家常备食材'}
- 自家常备食材清单：${pantryListText}
${mealScopeInstruction}`;

  try {
    const res = await callLlmChatCompletion(
      llmConfig,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { maxTokens: 2000, temperature: 0.45, timeoutMs: 38000 }
    );

    const parsed = extractJsonObject(res.content);
    if (!parsed || !Array.isArray(parsed.meals)) {
      throw new Error('模型返回格式无法解析为三餐结构');
    }

    const fallback = buildFallbackMealPlan(opts);
    const parsedMealsByType = new Map<SingleMealPlan['mealType'], SingleMealPlan>();

    for (const rawMeal of parsed.meals) {
      if (!rawMeal || typeof rawMeal !== 'object') continue;
      const m = rawMeal as Record<string, unknown>;
      const mt = m.mealType as SingleMealPlan['mealType'];
      if (!VALID_MEAL_TYPES.includes(mt)) continue;
      const ingredients = normalizeIngredients(m.ingredients, pantryNames);
      if (ingredients.length === 0) continue;

      parsedMealsByType.set(mt, {
        mealType: mt,
        title: typeof m.title === 'string' && m.title.trim() ? m.title.trim().slice(0, 80) : '均衡控糖餐',
        targetTime:
          typeof m.targetTime === 'string' && m.targetTime.trim()
            ? m.targetTime.trim().slice(0, 30)
            : mt === 'breakfast'
            ? '07:30 - 08:15'
            : mt === 'lunch'
            ? '12:00 - 12:45'
            : '18:00 - 18:45',
        estimatedCarbsG: Math.min(150, Math.max(10, Math.round(Number(m.estimatedCarbsG) || 40))),
        estimatedKcal: Math.min(1200, Math.max(150, Math.round(Number(m.estimatedKcal) || 400))),
        glycemicImpact:
          typeof m.glycemicImpact === 'string' && m.glycemicImpact.trim()
            ? m.glycemicImpact.trim().slice(0, 24)
            : '平稳控糖',
        ingredients,
        cookingTips:
          typeof m.cookingTips === 'string' && m.cookingTips.trim()
            ? m.cookingTips.trim().slice(0, 180)
            : '少油少盐烹调，不额外加糖及勾芡。',
        eatingOrderTip:
          typeof m.eatingOrderTip === 'string' && m.eatingOrderTip.trim()
            ? m.eatingOrderTip.trim().slice(0, 140)
            : '先菜后肉蛋，最后适量主食，细嚼慢咽。',
      });
    }

    let finalMeals: SingleMealPlan[];
    if (opts.regenerateMealType && opts.existingPlan?.meals?.length === 3) {
      const targetMeal =
        parsedMealsByType.get(opts.regenerateMealType) ??
        fallback.meals.find((f) => f.mealType === opts.regenerateMealType)!;
      finalMeals = opts.existingPlan.meals.map((old) =>
        old.mealType === opts.regenerateMealType ? targetMeal : old
      );
    } else {
      finalMeals = VALID_MEAL_TYPES.map(
        (mt) => parsedMealsByType.get(mt) ?? fallback.meals.find((f) => f.mealType === mt)!
      );
    }

    const summaryNote =
      typeof parsed.summaryNote === 'string' && parsed.summaryNote.trim()
        ? parsed.summaryNote.trim().slice(0, 240)
        : fallback.summaryNote;

    return {
      plan: {
        id: `plan_${Date.now().toString(36)}`,
        generatedAtMs: Date.now(),
        summaryNote,
        basedOnAvgMmol: opts.avgMmol ?? null,
        meals: finalMeals,
        source: 'llm',
      },
    };
  } catch (error) {
    const fallback = buildFallbackMealPlan(opts);
    const rawMsg = error instanceof Error ? error.message : '大模型请求异常';
    const msg = /401|Invalid token/i.test(rawMsg)
      ? 'API Key 鉴权失败，请管理员在后台更新有效密钥'
      : rawMsg.slice(0, 90);
    return {
      plan: fallback,
      warning: `智能配餐模型暂不可用（${msg}），已为您启用本地营养规则配餐方案。`,
    };
  }
}
