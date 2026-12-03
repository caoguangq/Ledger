import { SCHEMA_VERSION } from '../db/schema';
import type { Category, Transaction, TxType } from '../db/types';

export interface BackupData {
  schema_version: number;
  exported_at: string;
  categories: Category[];
  transactions: Transaction[];
  settings: Record<string, string>;
}

export type ParseResult = { ok: true; data: BackupData } | { ok: false; error: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TX_TYPES: TxType[] = ['expense', 'income'];

function fail(error: string): ParseResult {
  return { ok: false, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function buildBackup(input: {
  categories: Category[];
  transactions: Transaction[];
  settings: Record<string, string>;
  exportedAt: string;
  schemaVersion?: number;
}): BackupData {
  return {
    schema_version: input.schemaVersion ?? SCHEMA_VERSION,
    exported_at: input.exportedAt,
    categories: input.categories,
    transactions: input.transactions,
    settings: input.settings,
  };
}

export function parseBackup(text: string, currentSchemaVersion: number): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail('无法解析：文件不是合法的 JSON');
  }
  if (!isRecord(raw)) return fail('无法解析：顶层结构不是对象');

  const version = raw.schema_version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return fail('版本号无效：schema_version 必须是正整数');
  }
  if (version > currentSchemaVersion) {
    return fail(`版本过高：备份来自 schema_version ${version}，当前 App 仅支持 ${currentSchemaVersion}`);
  }

  const rawCategories = raw.categories;
  const rawTransactions = raw.transactions;
  if (!Array.isArray(rawCategories)) return fail('格式错误：categories 必须是数组');
  if (!Array.isArray(rawTransactions)) return fail('格式错误：transactions 必须是数组');
  if (!isRecord(raw.settings)) return fail('格式错误：settings 必须是对象');

  const categories: Category[] = [];
  const categoryIds = new Set<string>();
  for (const c of rawCategories as unknown[]) {
    if (!isRecord(c)) return fail('分类数据错误：分类项必须是对象');
    if (!isNonEmptyString(c.id)) return fail('分类数据错误：缺少分类 id');
    if (categoryIds.has(c.id)) return fail(`分类数据错误：分类 id 重复（${c.id}）`);
    if (!isNonEmptyString(c.name)) return fail('分类数据错误：缺少分类名称');
    if (typeof c.icon !== 'string' || typeof c.color !== 'string') {
      return fail('分类数据错误：icon 或 color 不是字符串');
    }
    if (!TX_TYPES.includes(c.type as TxType)) return fail('分类数据错误：分类类型非法');
    if (typeof c.sort_order !== 'number' || typeof c.is_builtin !== 'number') {
      return fail('分类数据错误：sort_order 或 is_builtin 不是数字');
    }
    categoryIds.add(c.id);
    categories.push({
      id: c.id,
      name: c.name,
      icon: c.icon,
      color: c.color,
      type: c.type as TxType,
      sort_order: c.sort_order as number,
      is_builtin: c.is_builtin as number,
    });
  }

  const transactions: Transaction[] = [];
  const txIds = new Set<string>();
  for (const t of rawTransactions as unknown[]) {
    if (!isRecord(t)) return fail('流水数据错误：流水项必须是对象');
    if (!isNonEmptyString(t.id)) return fail('流水数据错误：缺少流水 id');
    if (txIds.has(t.id)) return fail(`流水数据错误：流水 id 重复（${t.id}）`);
    if (!TX_TYPES.includes(t.type as TxType)) return fail('流水数据错误：类型非法');
    if (typeof t.amount_cents !== 'number' || !Number.isSafeInteger(t.amount_cents) || t.amount_cents <= 0) {
      return fail('流水数据错误：金额必须是正整数（分）');
    }
    if (!isNonEmptyString(t.category_id) || !categoryIds.has(t.category_id)) {
      return fail(`流水数据错误：引用了不存在的分类（${String(t.category_id)}）`);
    }
    if (typeof t.note !== 'string') return fail('流水数据错误：备注不是字符串');
    if (typeof t.occurred_at !== 'string' || !DATE_PATTERN.test(t.occurred_at)) {
      return fail(`流水数据错误：日期格式应为 YYYY-MM-DD（${String(t.occurred_at)}）`);
    }
    if (typeof t.created_at !== 'string' || typeof t.updated_at !== 'string') {
      return fail('流水数据错误：created_at / updated_at 不是字符串');
    }
    txIds.add(t.id);
    transactions.push({
      id: t.id,
      type: t.type as TxType,
      amount_cents: t.amount_cents as number,
      category_id: t.category_id as string,
      note: t.note as string,
      occurred_at: t.occurred_at as string,
      created_at: t.created_at as string,
      updated_at: t.updated_at as string,
    });
  }

  const settings: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.settings as Record<string, unknown>)) {
    if (typeof value !== 'string') return fail(`设置数据错误：settings.${key} 不是字符串`);
    settings[key] = value;
  }

  return {
    ok: true,
    data: {
      schema_version: version,
      exported_at: typeof raw.exported_at === 'string' ? raw.exported_at : '',
      categories,
      transactions,
      settings,
    },
  };
}
