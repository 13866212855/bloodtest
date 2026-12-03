import { NextRequest, NextResponse } from 'next/server';
import {
  clampValueMmol,
  sanitizeDisplayName,
  sanitizeNote,
  VALID_ID_REGEX,
} from '@/lib/glucose-utils';
import { deleteServerRecord, upsertServerRecord } from '@/lib/server/store';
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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length > 80 || !VALID_ID_REGEX.test(id)) {
    return NextResponse.json({ error: '无效的记录 ID' }, { status: 400 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const valueNum = Number(body.valueMmol);
    const measuredAtMs = Number(body.measuredAtMs);
    if (!Number.isFinite(valueNum) || valueNum <= 0 || !Number.isFinite(measuredAtMs) || measuredAtMs <= 0) {
      return NextResponse.json({ error: '血糖数值或时间无效' }, { status: 400 });
    }

    const updated = upsertServerRecord({
      id,
      uid: typeof body.uid === 'string' && body.uid.trim() ? body.uid.trim().slice(0, 128) : 'local_preview',
      valueMmol: clampValueMmol(valueNum),
      context: VALID_CONTEXTS.includes(body.context as MeasurementContext)
        ? (body.context as MeasurementContext)
        : 'random',
      measuredAtMs: Math.round(measuredAtMs),
      note: sanitizeNote(typeof body.note === 'string' ? body.note : ''),
      mealLevel: VALID_MEAL_LEVELS.includes(body.mealLevel as MealLevel)
        ? (body.mealLevel as MealLevel)
        : 'none',
      exerciseLevel: VALID_EXERCISE_LEVELS.includes(body.exerciseLevel as ExerciseLevel)
        ? (body.exerciseLevel as ExerciseLevel)
        : 'none',
      medicationTaken: Boolean(body.medicationTaken),
      submitterName:
        typeof body.submitterName === 'string' && body.submitterName.trim()
          ? sanitizeDisplayName(body.submitterName)
          : '控糖用户',
    });

    return NextResponse.json({ record: updated });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || id.length > 80 || !VALID_ID_REGEX.test(id)) {
    return NextResponse.json({ error: '无效的记录 ID' }, { status: 400 });
  }

  deleteServerRecord(id);
  return NextResponse.json({ ok: true });
}
