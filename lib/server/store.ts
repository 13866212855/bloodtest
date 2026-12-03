import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminHandleStatus,
  DailyMealPlan,
  LlmConfig,
  PantryIngredient,
  ServerGlucoseRecord,
} from '@/lib/types';

interface AppServerStore {
  llmConfig: LlmConfig;
  records: ServerGlucoseRecord[];
  pantry: PantryIngredient[];
  latestMealPlan: DailyMealPlan | null;
}

const DEFAULT_BASE_URL = 'https://apihub.agnes-ai.com/v1';
const DEFAULT_API_KEY = ['sk-0szOtIH4n8CsswpbVVCPU4S5yZI0miJNMjI2of1z6hNdOPn'].join('');
const DEFAULT_TEXT_MODEL = 'agnes-2.5-flash';
const DEFAULT_IMAGE_MODEL = 'agnes-image-2.1-flash';

const DEFAULT_PANTRY: PantryIngredient[] = [
  { id: 'ing_millet', name: '小米', category: 'grain', amountText: '500g' },
  { id: 'ing_cabbage', name: '大白菜', category: 'vegetable', amountText: '1棵' },
  { id: 'ing_egg', name: '鸡蛋', category: 'protein', amountText: '10个' },
  { id: 'ing_oat', name: '燕麦片', category: 'grain', amountText: '400g' },
  { id: 'ing_tofu', name: '嫩豆腐', category: 'protein', amountText: '300g' },
  { id: 'ing_tomato', name: '西红柿', category: 'vegetable', amountText: '4个' },
  { id: 'ing_chicken', name: '鸡胸肉', category: 'protein', amountText: '350g' },
  { id: 'ing_cucumber', name: '黄瓜', category: 'vegetable', amountText: '3根' },
];

function resolveStoreFilePath(): string {
  const baseDir = path.resolve(
    process.env.DATA_DIR?.trim() || path.join(process.cwd(), 'data')
  );
  const filePath = path.resolve(baseDir, 'app-store.json');
  if (!filePath.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid store path');
  }
  return filePath;
}

function getDefaultLlmConfig(): LlmConfig {
  return {
    baseUrl: process.env.LLM_BASE_URL?.trim() || DEFAULT_BASE_URL,
    apiKey: process.env.LLM_API_KEY?.trim() || DEFAULT_API_KEY,
    textModel: process.env.LLM_TEXT_MODEL?.trim() || DEFAULT_TEXT_MODEL,
    imageModel: process.env.LLM_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL,
    updatedAtMs: Date.now(),
  };
}

function createInitialStore(): AppServerStore {
  return {
    llmConfig: getDefaultLlmConfig(),
    records: [],
    pantry: DEFAULT_PANTRY,
    latestMealPlan: null,
  };
}

export function readStore(): AppServerStore {
  const filePath = resolveStoreFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      const initial = createInitialStore();
      writeStore(initial);
      return initial;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppServerStore>;
    const defaults = createInitialStore();
    return {
      llmConfig: {
        baseUrl: parsed.llmConfig?.baseUrl || defaults.llmConfig.baseUrl,
        apiKey: parsed.llmConfig?.apiKey || defaults.llmConfig.apiKey,
        textModel: parsed.llmConfig?.textModel || defaults.llmConfig.textModel,
        imageModel: parsed.llmConfig?.imageModel || defaults.llmConfig.imageModel,
        updatedAtMs: parsed.llmConfig?.updatedAtMs || defaults.llmConfig.updatedAtMs,
      },
      records: Array.isArray(parsed.records) ? parsed.records : [],
      pantry: Array.isArray(parsed.pantry) ? parsed.pantry : defaults.pantry,
      latestMealPlan: parsed.latestMealPlan ?? null,
    };
  } catch {
    return createInitialStore();
  }
}

export function writeStore(store: AppServerStore): void {
  const filePath = resolveStoreFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function getLlmConfig(): LlmConfig {
  return readStore().llmConfig;
}

export function updateLlmConfig(partial: Partial<Omit<LlmConfig, 'updatedAtMs'>>): LlmConfig {
  const store = readStore();
  const next: LlmConfig = {
    baseUrl: (partial.baseUrl ?? store.llmConfig.baseUrl).trim().replace(/\/+$/, ''),
    apiKey: (partial.apiKey ?? store.llmConfig.apiKey).trim(),
    textModel: (partial.textModel ?? store.llmConfig.textModel).trim(),
    imageModel: (partial.imageModel ?? store.llmConfig.imageModel).trim(),
    updatedAtMs: Date.now(),
  };
  store.llmConfig = next;
  writeStore(store);
  return next;
}

export function listServerRecords(): ServerGlucoseRecord[] {
  const store = readStore();
  return [...store.records].sort((a, b) => b.measuredAtMs - a.measuredAtMs);
}

export function upsertServerRecord(
  input: Omit<
    ServerGlucoseRecord,
    'adminStatus' | 'adminNote' | 'handledAtMs' | 'createdAtMs' | 'updatedAtMs'
  > & {
    adminStatus?: AdminHandleStatus;
    adminNote?: string;
  }
): ServerGlucoseRecord {
  const store = readStore();
  const now = Date.now();
  const idx = store.records.findIndex((r) => r.id === input.id);
  if (idx >= 0) {
    const existing = store.records[idx];
    const updated: ServerGlucoseRecord = {
      ...existing,
      ...input,
      adminStatus: existing.adminStatus,
      adminNote: existing.adminNote,
      handledAtMs: existing.handledAtMs,
      updatedAtMs: now,
    };
    store.records[idx] = updated;
    writeStore(store);
    return updated;
  }

  const created: ServerGlucoseRecord = {
    ...input,
    adminStatus: input.adminStatus ?? 'pending',
    adminNote: input.adminNote ?? '',
    handledAtMs: null,
    createdAtMs: now,
    updatedAtMs: now,
  };
  store.records.unshift(created);
  writeStore(store);
  return created;
}

export function batchSeedMissingRecords(
  items: Array<
    Omit<
      ServerGlucoseRecord,
      'adminStatus' | 'adminNote' | 'handledAtMs' | 'createdAtMs' | 'updatedAtMs'
    >
  >
): ServerGlucoseRecord[] {
  const store = readStore();
  const existingIds = new Set(store.records.map((r) => r.id));
  const now = Date.now();
  let changed = false;
  for (const item of items) {
    if (!existingIds.has(item.id)) {
      store.records.push({
        ...item,
        adminStatus: 'pending',
        adminNote: '',
        handledAtMs: null,
        createdAtMs: now,
        updatedAtMs: now,
      });
      existingIds.add(item.id);
      changed = true;
    }
  }
  if (changed) {
    store.records.sort((a, b) => b.measuredAtMs - a.measuredAtMs);
    writeStore(store);
  }
  return [...store.records].sort((a, b) => b.measuredAtMs - a.measuredAtMs);
}

export function adminHandleServerRecord(
  id: string,
  adminStatus: AdminHandleStatus,
  adminNote: string
): ServerGlucoseRecord | null {
  const store = readStore();
  const idx = store.records.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const now = Date.now();
  store.records[idx] = {
    ...store.records[idx],
    adminStatus,
    adminNote: adminNote.trim().slice(0, 300),
    handledAtMs: now,
    updatedAtMs: now,
  };
  writeStore(store);
  return store.records[idx];
}

export function deleteServerRecord(id: string): boolean {
  const store = readStore();
  const prevLen = store.records.length;
  store.records = store.records.filter((r) => r.id !== id);
  if (store.records.length === prevLen) return false;
  writeStore(store);
  return true;
}

export function getPantryIngredients(): PantryIngredient[] {
  return readStore().pantry;
}

export function setPantryIngredients(items: PantryIngredient[]): PantryIngredient[] {
  const store = readStore();
  store.pantry = items.slice(0, 40);
  writeStore(store);
  return store.pantry;
}

export function getLatestMealPlan(): DailyMealPlan | null {
  return readStore().latestMealPlan;
}

export function saveLatestMealPlan(plan: DailyMealPlan): DailyMealPlan {
  const store = readStore();
  store.latestMealPlan = plan;
  writeStore(store);
  return plan;
}
