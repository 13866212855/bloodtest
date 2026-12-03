export type GlucoseUnit = 'mmol/L' | 'mg/dL';

export type MeasurementContext =
  | 'fasting'
  | 'before_breakfast'
  | 'after_breakfast'
  | 'before_lunch'
  | 'after_lunch'
  | 'before_dinner'
  | 'after_dinner'
  | 'bedtime'
  | 'random';

export type MealLevel = 'none' | 'light' | 'normal' | 'heavy';

export type ExerciseLevel = 'none' | 'light' | 'moderate' | 'intense';

export type GlucoseStatus = 'low' | 'normal' | 'elevated' | 'high';

export type DateRangeOption = '7d' | '14d' | '30d' | '90d' | 'all';

export type AdminHandleStatus = 'pending' | 'reviewed' | 'flagged';

export type PantryCategory =
  | 'grain'
  | 'vegetable'
  | 'protein'
  | 'dairy_nut'
  | 'condiment'
  | 'other';

export interface PantryIngredient {
  id: string;
  name: string;
  category: PantryCategory;
  amountText: string;
}

export interface UserSettings {
  uid: string;
  displayName: string;
  unit: GlucoseUnit;
  fastingLow: number;
  fastingHigh: number;
  postMealLow: number;
  postMealHigh: number;
  generalLow: number;
  generalHigh: number;
}

export interface GlucoseRecord {
  id: string;
  uid: string;
  valueMmol: number;
  context: MeasurementContext;
  measuredAtMs: number;
  note: string;
  mealLevel: MealLevel;
  exerciseLevel: ExerciseLevel;
  medicationTaken: boolean;
  submitterName?: string;
  adminStatus?: AdminHandleStatus;
  adminNote?: string;
  handledAtMs?: number | null;
}

export interface GlucoseRecordInput {
  valueMmol: number;
  context: MeasurementContext;
  measuredAtMs: number;
  note: string;
  mealLevel: MealLevel;
  exerciseLevel: ExerciseLevel;
  medicationTaken: boolean;
}

export interface ServerGlucoseRecord extends GlucoseRecord {
  submitterName: string;
  adminStatus: AdminHandleStatus;
  adminNote: string;
  handledAtMs: number | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  textModel: string;
  imageModel: string;
  updatedAtMs: number;
}

export interface MealIngredientItem {
  name: string;
  weightGrams: number;
  amountLabel: string;
  fromPantry: boolean;
}

export interface SingleMealPlan {
  mealType: 'breakfast' | 'lunch' | 'dinner';
  title: string;
  targetTime: string;
  estimatedCarbsG: number;
  estimatedKcal: number;
  glycemicImpact: string;
  ingredients: MealIngredientItem[];
  cookingTips: string;
  eatingOrderTip: string;
  imageUrl?: string;
  fallbackVisual?: boolean;
}

export interface DailyMealPlan {
  id: string;
  generatedAtMs: number;
  summaryNote: string;
  basedOnAvgMmol: number | null;
  meals: SingleMealPlan[];
  source: 'llm' | 'fallback';
}
