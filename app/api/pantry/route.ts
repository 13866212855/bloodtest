import { NextRequest, NextResponse } from 'next/server';
import { getPantryIngredients, setPantryIngredients } from '@/lib/server/store';
import type { PantryCategory, PantryIngredient } from '@/lib/types';

const VALID_CATEGORIES: PantryCategory[] = [
  'grain',
  'vegetable',
  'protein',
  'dairy_nut',
  'condiment',
  'other',
];

export async function GET() {
  return NextResponse.json({ items: getPantryIngredients() });
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as { items?: unknown };
    if (!Array.isArray(body.items)) {
      return NextResponse.json({ error: '食材列表格式无效' }, { status: 400 });
    }

    const cleaned: PantryIngredient[] = [];
    const seenNames = new Set<string>();

    for (const raw of body.items.slice(0, 40)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const name = typeof item.name === 'string' ? item.name.trim().slice(0, 40) : '';
      if (!name || seenNames.has(name)) continue;
      seenNames.add(name);

      const category = VALID_CATEGORIES.includes(item.category as PantryCategory)
        ? (item.category as PantryCategory)
        : 'other';

      const id =
        typeof item.id === 'string' && /^[a-zA-Z0-9_\-]+$/.test(item.id)
          ? item.id.slice(0, 60)
          : `ing_${Date.now().toString(36)}_${cleaned.length}`;

      const amountText =
        typeof item.amountText === 'string' ? item.amountText.trim().slice(0, 30) : '适量';

      cleaned.push({
        id,
        name,
        category,
        amountText: amountText || '适量',
      });
    }

    const saved = setPantryIngredients(cleaned);
    return NextResponse.json({ items: saved });
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }
}
