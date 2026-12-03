import { NextRequest, NextResponse } from 'next/server';
import {
  clampValueMmol,
  sanitizeDisplayName,
  sanitizeNote,
  VALID_ID_REGEX,
} from '@/lib/glucose-utils';
import {
  batchSeedMissingRecords,
  listServerRecords,
  upsertServerRecord,
} from '@/lib/server/store';
import type { ExerciseLevel, MealLevel, MeasurementContext } from '@/lib/types';

const VALID_CONTEXTS: MeasurementContext[] = [
  'fasting',
  'before_breakfast',
  'after_breakfast',
  'before_lunch',
  'after_lunch',
  'before_dinner',
  'after_dinner',
  'bedtime',
  'random',
];
const VALID_MEAL_LEVELS: MealLevel[] = ['none', 'light', 'normal', 'heavy'];
const VALID_EXERCISE_LEVELS: ExerciseLevel[] = ['none', 'light', 'moderate', 'intense'];

function validateRecordPayload(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  if (!id || id.length > 80 || !VALID_ID_REGEX.test(id)) return null;

  const uid =
    typeof r.uid === 'string' && r.uid.trim()
      ? r.uid.trim().slice(0, 128)
      : 'local_preview';

  const valueNum = Number(r.valueMmol);
  if (!Number.isFinite(valueNum) || valueNum <= 0) return null;

  const context = VALID_CONTEXTS.includes(r.context as MeasurementContext)
    ? (r.context as MeasurementContext)
    : 'random';

  const measuredAtMs = Number(r.measuredAtMs);
  if (!Number.isFinite(measuredAtMs) || measuredAtMs <= 0) return null;

  const mealLevel = VALID_MEAL_LEVELS.includes(r.mealLevel as MealLevel)
    ? (r.mealLevel as MealLevel)
    : 'none';

  const exerciseLevel = VALID_EXERCISE_LEVELS.includes(r.exerciseLevel as ExerciseLevel)
    ? (r.exerciseLevel as ExerciseLevel)
    : 'none';

  const submitterName =
    typeof r.submitterName === 'string' && r.submitterName.trim()
      ? sanitizeDisplayName(r.submitterName)
      : '控糖用户';

  return {
    id,
    uid,
    valueMmol: clampValueMmol(valueNum),
    context,
    measuredAtMs: Math.round(measuredAtMs),
    note: sanitizeNote(typeof r.note === 'string' ? r.note : ''),
    mealLevel,
    exerciseLevel,
    medicationTaken: Boolean(r.medicationTaken),
    submitterName,
  };
}

export async function GET() {
  const records = listServerRecords();
  return NextResponse.json({ records });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { batch?: unknown } & Record<string, unknown>;
    if (Array.isArray(body.batch)) {
      const validItems = body.batch
        .slice(0, 200)
        .map(validateRecordPayload)
        .filter((x): x is NonNullable<typeof x> => x !== null);
      const records = batchSeedMissingRecords(validItems);
      return NextResponse.json({ records });
    }

    const valid = validateRecordPayload(body);
    if (!valid) {
      return NextResponse.json({ error: '血糖记录参数无效' }, { status: 400 });
    }

    const saved = upsertServerRecord(valid);
    return NextResponse.json({ record: saved });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}
