'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  ChefHat,
  Clock,
  RefreshCw,
  Settings2,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { displayValue, formatDateTimeCN } from '@/lib/glucose-utils';
import { safeFetchJson } from '@/lib/safe-fetch';
import type {
  DailyMealPlan,
  PantryIngredient,
  SingleMealPlan,
  UserSettings,
} from '@/lib/types';

interface MealPlanViewProps {
  pantryIngredients: PantryIngredient[];
  settings: UserSettings;
  avgMmol: number | null;
  highPct: number;
  onGoToSettings: () => void;
}

const MEAL_META: Record<
  SingleMealPlan['mealType'],
  { label: string; accentClass: string; headerBg: string }
> = {
  breakfast: {
    label: '早餐方案',
    accentClass: 'text-amber-700',
    headerBg: 'bg-amber-50/70',
  },
  lunch: {
    label: '午餐方案',
    accentClass: 'text-teal-700',
    headerBg: 'bg-teal-50/70',
  },
  dinner: {
    label: '晚餐方案',
    accentClass: 'text-sky-700',
    headerBg: 'bg-sky-50/70',
  },
};

export function MealPlanView({
  pantryIngredients,
  settings,
  avgMmol,
  highPct,
  onGoToSettings,
}: MealPlanViewProps) {
  const [plan, setPlan] = useState<DailyMealPlan | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [regeneratingMeal, setRegeneratingMeal] = useState<SingleMealPlan['mealType'] | null>(null);
  const [imageLoadingMeal, setImageLoadingMeal] = useState<SingleMealPlan['mealType'] | null>(null);
  const [activityLevel, setActivityLevel] = useState<'sedentary' | 'light' | 'moderate'>('light');
  const [dietaryNote, setDietaryNote] = useState('');
  const [prioritizePantry, setPrioritizePantry] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGeneratePlan = useCallback(
    async (regenerateMealType?: SingleMealPlan['mealType']) => {
      if (regenerateMealType) {
        setRegeneratingMeal(regenerateMealType);
      } else {
        setGenerating(true);
      }
      setNotice(null);
      setErrorMsg(null);

      try {
        const res = await safeFetchJson<{
          plan?: DailyMealPlan;
          warning?: string | null;
          error?: string;
        }>('/api/meal-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            avgMmol,
            fastingHigh: settings.fastingHigh,
            postMealHigh: settings.postMealHigh,
            highPct,
            activityLevel,
            dietaryNote,
            prioritizePantry,
            regenerateMealType,
          }),
        });
        if (res.errorText) {
          throw new Error(res.errorText);
        }
        if (!res.ok || !res.data?.plan) {
          throw new Error(res.data?.error || '生成三餐方案失败');
        }
        setPlan(res.data.plan);
        if (res.data.warning) {
          setNotice(res.data.warning);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '生成三餐方案失败');
      } finally {
        setGenerating(false);
        setRegeneratingMeal(null);
      }
    },
    [
      avgMmol,
      settings.fastingHigh,
      settings.postMealHigh,
      highPct,
      activityLevel,
      dietaryNote,
      prioritizePantry,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await safeFetchJson<{ plan?: DailyMealPlan | null }>('/api/meal-plan');
        if (
          res.ok &&
          !cancelled &&
          res.data?.plan &&
          Array.isArray(res.data.plan.meals) &&
          res.data.plan.meals.length === 3
        ) {
          setPlan(res.data.plan);
          setLoadingInitial(false);
          return;
        }
      } catch {
        // fallback to generate below
      }
      if (!cancelled) {
        setLoadingInitial(false);
        await handleGeneratePlan();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handleGeneratePlan]);

  const handleGenerateMealImage = async (meal: SingleMealPlan) => {
    setImageLoadingMeal(meal.mealType);
    setErrorMsg(null);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        imageUrl?: string;
        fallbackVisual?: boolean;
        warning?: string;
        error?: string;
      }>('/api/meal-plan/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mealType: meal.mealType,
          title: meal.title,
          ingredients: meal.ingredients.map((i) => `${i.name}${i.weightGrams}g`),
        }),
      });

      if (res.errorText) {
        throw new Error(res.errorText);
      }
      const payload = res.data;
      if (payload?.imageUrl) {
        setPlan((prev) =>
          prev
            ? {
                ...prev,
                meals: prev.meals.map((m) =>
                  m.mealType === meal.mealType
                    ? { ...m, imageUrl: payload.imageUrl, fallbackVisual: false }
                    : m
                ),
              }
            : prev
        );
        return;
      }

      if (payload?.fallbackVisual) {
        setPlan((prev) =>
          prev
            ? {
                ...prev,
                meals: prev.meals.map((m) =>
                  m.mealType === meal.mealType
                    ? { ...m, imageUrl: undefined, fallbackVisual: true }
                    : m
                ),
              }
            : prev
        );
        if (payload.warning) {
          setNotice(payload.warning);
        }
        return;
      }

      throw new Error(payload?.error || '菜品参考图生成失败');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成参考图失败');
    } finally {
      setImageLoadingMeal(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Header & Pantry Context */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ChefHat className="w-4 h-4 text-teal-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                每日控糖三餐搭配建议
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              结合您当前的血糖控制情况与家中现有食材库存，精确规划早、中、晚三餐的食材品种与克重，帮助平缓餐后血糖曲线。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onGoToSettings}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 text-teal-700" />
              去个人设置管理食材（{pantryIngredients.length} 项）
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleGeneratePlan()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? '智能生成配餐中...' : '生成今日三餐食谱'}
            </button>
          </div>
        </div>

        {/* Unboxed telemetry + pantry preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-4 border-t border-slate-100 items-center">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>当前参照血糖：</span>
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {avgMmol !== null
                  ? `均值 ${displayValue(avgMmol, settings.unit)} ${settings.unit}`
                  : '按标准稳糖模式'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-700">
                餐后目标 ≤ {displayValue(settings.postMealHigh, settings.unit)} {settings.unit}
              </span>
            </div>
            <div className="text-xs text-slate-600 leading-relaxed">
              <span className="font-medium text-slate-800">当前自家食材库存：</span>
              {pantryIngredients.length > 0 ? (
                <span>
                  {pantryIngredients.map((i) => `${i.name}(${i.amountText})`).join(' · ')}
                </span>
              ) : (
                <span className="text-amber-700">暂未配置自家食材，建议先前往个人设置添加</span>
              )}
            </div>
          </div>

          {/* Generation Options */}
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <select
              value={activityLevel}
              onChange={(e) =>
                setActivityLevel(e.target.value as 'sedentary' | 'light' | 'moderate')
              }
              aria-label="今日活动量"
              className="px-3 py-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
            >
              <option value="sedentary">活动量：久坐少动</option>
              <option value="light">活动量：日常轻度活动</option>
              <option value="moderate">活动量：中等体力运动</option>
            </select>

            <input
              type="text"
              value={dietaryNote}
              maxLength={80}
              onChange={(e) => setDietaryNote(e.target.value)}
              placeholder="忌口/偏好（如：少辣、不吃香菜）"
              className="px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-teal-600"
            />

            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={prioritizePantry}
                onChange={(e) => setPrioritizePantry(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-teal-700"
              />
              <span>强优先消耗「个人设置」中的自家常备食材</span>
            </label>
          </div>
        </div>

        {notice && (
          <div className="px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
            {notice}
          </div>
        )}
        {errorMsg && (
          <div className="px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Plan Summary Banner */}
      {plan && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p className="text-xs text-slate-700 leading-relaxed">{plan.summaryNote}</p>
          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
            更新于 {formatDateTimeCN(plan.generatedAtMs)} ·{' '}
            {plan.source === 'llm' ? '智能营养模型生成' : '临床稳糖规则配餐'}
          </span>
        </div>
      )}

      {/* Loading Skeleton */}
      {(loadingInitial || generating) && !plan && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-xl p-5 h-[420px] animate-pulse space-y-4"
            >
              <div className="h-4 w-24 bg-slate-200 rounded" />
              <div className="h-6 w-48 bg-slate-200 rounded" />
              <div className="space-y-2 pt-4">
                <div className="h-8 bg-slate-100 rounded" />
                <div className="h-8 bg-slate-100 rounded" />
                <div className="h-8 bg-slate-100 rounded" />
                <div className="h-8 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3-Meal Grid */}
      {plan && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {plan.meals.map((meal) => {
            const meta = MEAL_META[meal.mealType];
            const isMealRefreshing = regeneratingMeal === meal.mealType;
            const isImageLoading = imageLoadingMeal === meal.mealType;

            return (
              <article
                key={meal.mealType}
                className="bg-white border border-slate-200 rounded-xl flex flex-col justify-between overflow-hidden"
              >
                <div>
                  {/* Card Top Header */}
                  <div className={`px-5 py-4 border-b border-slate-100 ${meta.headerBg} space-y-2`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-semibold ${meta.accentClass}`}>
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500">
                        <Clock className="w-3.5 h-3.5" />
                        {meal.targetTime}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 leading-snug">
                      {meal.title}
                    </h3>
                    <div className="text-xs text-slate-600 font-mono tabular-nums">
                      <span>碳水约 {meal.estimatedCarbsG}g</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span>热量约 {meal.estimatedKcal} kcal</span>
                      <span aria-hidden="true" className="mx-1.5 text-slate-300">
                        ·
                      </span>
                      <span className="font-sans text-emerald-700 font-medium">
                        {meal.glycemicImpact}
                      </span>
                    </div>
                  </div>

                  {/* Generated Meal Image Preview or Balanced Plate Visual */}
                  {meal.imageUrl ? (
                    <div className="border-b border-slate-100 bg-slate-50">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={meal.imageUrl}
                        alt={meal.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-44 object-cover"
                      />
                    </div>
                  ) : meal.fallbackVisual ? (
                    <div className="border-b border-slate-100 bg-slate-50/90 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">
                          控糖餐盘配比参考图（211 均衡模式）
                        </span>
                        <span className="font-mono tabular-nums">
                          总重 {meal.ingredients.reduce((s, i) => s + i.weightGrams, 0)}g
                        </span>
                      </div>
                      <div className="grid grid-cols-12 gap-1.5 h-20">
                        <div className="col-span-6 rounded-lg bg-emerald-50 border border-emerald-200/80 p-2.5 flex flex-col justify-between">
                          <span className="text-[11px] font-semibold text-emerald-800">
                            1/2 高纤蔬菜垫底
                          </span>
                          <span className="text-[11px] text-emerald-700 truncate">
                            先吃慢嚼延缓升糖
                          </span>
                        </div>
                        <div className="col-span-3 rounded-lg bg-amber-50 border border-amber-200/80 p-2.5 flex flex-col justify-between">
                          <span className="text-[11px] font-semibold text-amber-800">
                            1/4 蛋白
                          </span>
                          <span className="text-[11px] text-amber-700 truncate">蛋肉豆奶</span>
                        </div>
                        <div className="col-span-3 rounded-lg bg-sky-50 border border-sky-200/80 p-2.5 flex flex-col justify-between">
                          <span className="text-[11px] font-semibold text-sky-800">
                            1/4 粗粮
                          </span>
                          <span className="text-[11px] text-sky-700 font-mono tabular-nums truncate">
                            约{meal.estimatedCarbsG}g碳水
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Ingredient Gram Weights Table */}
                  <div className="p-5 space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Utensils className="w-3.5 h-3.5 text-teal-700" />
                          食材清单与建议克重
                        </span>
                        <span className="text-[11px] text-slate-400">克重 / 用量</span>
                      </div>

                      <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-lg">
                        {meal.ingredients.map((ing, idx) => (
                          <div
                            key={`${ing.name}_${idx}`}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-slate-900">{ing.name}</span>
                              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={
                                  ing.fromPantry ? 'text-teal-700 font-medium' : 'text-slate-400'
                                }
                              >
                                {ing.fromPantry ? '自家库存' : '建议搭配'}
                              </span>
                            </div>
                            <div className="text-right shrink-0 font-mono tabular-nums">
                              <span className="font-semibold text-slate-900">
                                {ing.weightGrams}g
                              </span>
                              {ing.amountLabel && ing.amountLabel !== `${ing.weightGrams}g` && (
                                <div className="text-[11px] text-slate-500 font-sans">
                                  {ing.amountLabel}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Cooking & Eating Order Guidance */}
                    <div className="space-y-2.5 text-xs leading-relaxed">
                      <div className="p-3 bg-slate-50 border border-slate-200/70 rounded-lg space-y-1">
                        <div className="font-semibold text-slate-800">烹饪控糖要点</div>
                        <p className="text-slate-600">{meal.cookingTips}</p>
                      </div>
                      <div className="p-3 bg-emerald-50/50 border border-emerald-200/70 rounded-lg space-y-1">
                        <div className="font-semibold text-emerald-900">进餐顺序建议</div>
                        <p className="text-emerald-800">{meal.eatingOrderTip}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isImageLoading}
                    onClick={() => handleGenerateMealImage(meal)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5 text-teal-700" />
                    {isImageLoading
                      ? '绘图中...'
                      : meal.imageUrl || meal.fallbackVisual
                      ? '重新生成菜品图'
                      : '生成菜品参考图'}
                  </button>

                  <button
                    type="button"
                    disabled={isMealRefreshing || generating}
                    onClick={() => handleGeneratePlan(meal.mealType)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 hover:bg-teal-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isMealRefreshing ? 'animate-spin' : ''}`}
                    />
                    {isMealRefreshing ? '调整中...' : '换一换'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
