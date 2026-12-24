import { heroBalance } from '../../src/lib/balance';

test('预算内：显示本月还剩与已用百分比', () => {
  expect(heroBalance({ expense_cents: 234050, income_cents: 800000 }, 400000)).toEqual({
    mode: 'budget', label: '本月还剩', amountCents: 165950, isNegative: false,
    percentUsed: 59, usedCents: 234050, budgetCents: 400000,
  });
});

test('刚好花完预算：还剩 0，已用 100%', () => {
  expect(heroBalance({ expense_cents: 400000, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'budget', amountCents: 0, percentUsed: 100,
  });
});

test('超支：显示超支额与大于 100%', () => {
  expect(heroBalance({ expense_cents: 500000, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'over', label: '已超支', amountCents: 100000, percentUsed: 125,
  });
});

test('未设预算：退化为本月结余', () => {
  expect(heroBalance({ expense_cents: 234050, income_cents: 800000 }, null)).toEqual({
    mode: 'noBudget', label: '本月结余', amountCents: 565950, isNegative: false,
    percentUsed: 0, usedCents: 234050, budgetCents: null,
  });
});

test('未设预算且入不敷出：标记负数并取绝对值', () => {
  expect(heroBalance({ expense_cents: 100, income_cents: 0 }, null)).toMatchObject({
    mode: 'noBudget', amountCents: 100, isNegative: true,
  });
});

test('预算为 0 或负数按未设预算处理', () => {
  expect(heroBalance({ expense_cents: 100, income_cents: 500 }, 0).mode).toBe('noBudget');
  expect(heroBalance({ expense_cents: 100, income_cents: 500 }, -1).mode).toBe('noBudget');
});

test('当月无支出：还剩全部预算，已用 0%', () => {
  expect(heroBalance({ expense_cents: 0, income_cents: 0 }, 400000)).toMatchObject({
    mode: 'budget', label: '本月还剩', amountCents: 400000, percentUsed: 0,
  });
});
