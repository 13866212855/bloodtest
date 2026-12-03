import type { PantryCategory, PantryIngredient } from './types';

export const PANTRY_CATEGORY_LABELS: Record<PantryCategory, string> = {
  grain: '主食杂粮',
  vegetable: '生鲜蔬菜',
  protein: '蛋肉豆鱼',
  dairy_nut: '奶类坚果',
  condiment: '调味辅料',
  other: '其他食材',
};

export const QUICK_PANTRY_PRESETS: Array<{
  name: string;
  category: PantryCategory;
  amountText: string;
}> = [
  { name: '小米', category: 'grain', amountText: '500g' },
  { name: '大白菜', category: 'vegetable', amountText: '1棵' },
  { name: '鸡蛋', category: 'protein', amountText: '10个' },
  { name: '燕麦片', category: 'grain', amountText: '400g' },
  { name: '糙米', category: 'grain', amountText: '1kg' },
  { name: '菠菜', category: 'vegetable', amountText: '300g' },
  { name: '西兰花', category: 'vegetable', amountText: '1颗' },
  { name: '西红柿', category: 'vegetable', amountText: '4个' },
  { name: '黄瓜', category: 'vegetable', amountText: '3根' },
  { name: '苦瓜', category: 'vegetable', amountText: '2根' },
  { name: '鸡胸肉', category: 'protein', amountText: '350g' },
  { name: '嫩豆腐', category: 'protein', amountText: '300g' },
  { name: '虾仁', category: 'protein', amountText: '250g' },
  { name: '纯牛奶', category: 'dairy_nut', amountText: '1L' },
  { name: '原味核桃', category: 'dairy_nut', amountText: '150g' },
];

export const DEFAULT_PANTRY_ITEMS: PantryIngredient[] = [
  { id: 'ing_millet', name: '小米', category: 'grain', amountText: '500g' },
  { id: 'ing_cabbage', name: '大白菜', category: 'vegetable', amountText: '1棵' },
  { id: 'ing_egg', name: '鸡蛋', category: 'protein', amountText: '10个' },
  { id: 'ing_oat', name: '燕麦片', category: 'grain', amountText: '400g' },
  { id: 'ing_tofu', name: '嫩豆腐', category: 'protein', amountText: '300g' },
  { id: 'ing_tomato', name: '西红柿', category: 'vegetable', amountText: '4个' },
  { id: 'ing_chicken', name: '鸡胸肉', category: 'protein', amountText: '350g' },
  { id: 'ing_cucumber', name: '黄瓜', category: 'vegetable', amountText: '3根' },
];

export function serializePantryForFirestore(items: PantryIngredient[]): string[] {
  return items.slice(0, 40).map((item) => {
    const line = `${item.name}|${item.category}|${item.amountText}`;
    return line.slice(0, 60);
  });
}

export function parsePantryFromFirestore(raw: unknown): PantryIngredient[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: PantryIngredient[] = [];
  raw.forEach((entry, idx) => {
    if (typeof entry !== 'string' || !entry.trim()) return;
    const [namePart, catPart, amtPart] = entry.split('|');
    const name = (namePart || '').trim().slice(0, 40);
    if (!name) return;
    const validCats: PantryCategory[] = [
      'grain',
      'vegetable',
      'protein',
      'dairy_nut',
      'condiment',
      'other',
    ];
    const category = validCats.includes(catPart as PantryCategory)
      ? (catPart as PantryCategory)
      : 'other';
    parsed.push({
      id: `ing_fs_${idx}_${name.slice(0, 6)}`,
      name,
      category,
      amountText: (amtPart || '适量').trim().slice(0, 30),
    });
  });
  return parsed;
}
