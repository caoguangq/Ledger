import type { CategoryTotal, TransactionWithCategory, TxType } from '../db/types';
import { formatDayHeader } from './dates';

export interface DayGroup {
  date: string;
  label: string;
  expense_cents: number;
  income_cents: number;
  items: TransactionWithCategory[];
}

export interface BudgetState {
  hasBudget: boolean;
  usedCents: number;
  remainingCents: number;
  ratio: number;
  isOver: boolean;
  overCents: number;
}

export const OTHER_BUCKET_ID = '__other__';

export function aggregateByCategory(
  rows: TransactionWithCategory[],
  type: TxType,
): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const row of rows) {
    if (row.type !== type) continue;
    const existing = map.get(row.category_id);
    if (existing) {
      existing.total_cents += row.amount_cents;
    } else {
      map.set(row.category_id, {
        category_id: row.category_id,
        name: row.category_name,
        icon: row.category_icon,
        color: row.category_color,
        total_cents: row.amount_cents,
      });
    }
  }
  return [...map.values()].sort(
    (a, b) => b.total_cents - a.total_cents || a.name.localeCompare(b.name, 'zh-Hans-CN'),
  );
}

/** 前 limit 个原样返回，其余合并成一项「其他」。 */
export function topCategories(totals: CategoryTotal[], limit: number): CategoryTotal[] {
  if (totals.length <= limit) return totals;

  const head = totals.slice(0, limit);
  const rest = totals.slice(limit);
  const restTotal = rest.reduce((sum, t) => sum + t.total_cents, 0);
  return [
    ...head,
    {
      category_id: OTHER_BUCKET_ID,
      name: '其他',
      icon: '⋯',
      color: '#94A3B8',
      total_cents: restTotal,
    },
  ];
}

export function groupByDay(rows: TransactionWithCategory[], today: string): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  for (const row of rows) {
    let group = groups.get(row.occurred_at);
    if (!group) {
      group = {
        date: row.occurred_at,
        label: formatDayHeader(row.occurred_at, today),
        expense_cents: 0,
        income_cents: 0,
        items: [],
      };
      groups.set(row.occurred_at, group);
    }
    group.items.push(row);
    if (row.type === 'expense') group.expense_cents += row.amount_cents;
    else group.income_cents += row.amount_cents;
  }
  return [...groups.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function budgetState(expenseCents: number, budgetCents: number | null): BudgetState {
  if (budgetCents === null || budgetCents <= 0) {
    return {
      hasBudget: false,
      usedCents: expenseCents,
      remainingCents: 0,
      ratio: 0,
      isOver: false,
      overCents: 0,
    };
  }
  const remaining = budgetCents - expenseCents;
  return {
    hasBudget: true,
    usedCents: expenseCents,
    remainingCents: remaining,
    ratio: expenseCents / budgetCents,
    isOver: remaining < 0,
    overCents: Math.max(0, expenseCents - budgetCents),
  };
}

/** 百分比 0..100，保留 1 位小数；总量为 0 时返回 0。 */
export function percent(part: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.round((part / total) * 1000) / 10;
}

/** 「其他」是排行榜的合并项，不对应任何真实分类，不能用于筛选/高亮。 */
export function isOtherBucket(id: string | null): boolean {
  return id === OTHER_BUCKET_ID;
}
