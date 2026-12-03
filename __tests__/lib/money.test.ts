import { parseAmountToCents, formatCents, formatCentsPlain, formatCentsInput } from '../../src/lib/money';

describe('parseAmountToCents', () => {
  it.each<[string, number]>([
    ['28', 2800], ['28.5', 2850], ['28.50', 2850], ['.5', 50], ['0.05', 5], ['1000000', 100000000],
  ])('%s -> %i', (input, expected) => {
    expect(parseAmountToCents(input)).toBe(expected);
  });

  it.each(['', '0', '0.00', 'abc', '1.2.3', '1.234', '-5', '1,000', '12345678', ' 28 '])(
    '拒绝非法输入 %s',
    (input) => expect(parseAmountToCents(input)).toBeNull(),
  );
});

describe('格式化', () => {
  test('formatCents 带千分位', () => {
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(128000)).toBe('1,280.00');
    expect(formatCents(100000000)).toBe('1,000,000.00');
  });
  test('CSV 与编辑用不带千分位', () => {
    expect(formatCentsPlain(128050)).toBe('1280.50');
    expect(formatCentsInput(2850)).toBe('28.50');
  });
});
