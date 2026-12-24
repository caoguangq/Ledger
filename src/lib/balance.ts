import type { MonthTotals } from '../db/types';

export type HeroMode = 'budget' | 'over' | 'noBudget';

export interface HeroBalance {
  mode: HeroMode;
  /** '本月还剩' | '已超支' | '本月结余' */
  label: string;
  /** 展示金额，非负 */
  amountCents: number;
  /** 仅 noBudget 且结余为负时为 true */
  isNegative: boolean;
  /** 整数百分比 */
  percentUsed: number;
  usedCents: number;
  budgetCents: number | null;
}

/** 首页 hero 的三种状态：预算内剩余、超支、未设预算退化为本月结余。 */
export function heroBalance(totals: MonthTotals, budgetCents: number | null): HeroBalance {
  const usedCents = totals.expense_cents;

  if (budgetCents === null || budgetCents <= 0) {
    const raw = totals.income_cents - usedCents;
    return {
      mode: 'noBudget',
      label: '本月结余',
      amountCents: Math.abs(raw),
      isNegative: raw < 0,
      percentUsed: 0,
      usedCents,
      budgetCents: null,
    };
  }

  const percentUsed = Math.round((usedCents / budgetCents) * 100);

  if (usedCents <= budgetCents) {
    return {
      mode: 'budget',
      label: '本月还剩',
      amountCents: budgetCents - usedCents,
      isNegative: false,
      percentUsed,
      usedCents,
      budgetCents,
    };
  }

  return {
    mode: 'over',
    label: '已超支',
    amountCents: usedCents - budgetCents,
    isNegative: false,
    percentUsed,
    usedCents,
    budgetCents,
  };
}
