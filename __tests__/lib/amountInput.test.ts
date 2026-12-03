import { appendAmountChar, backspaceAmount } from '../../src/lib/money';

describe('appendAmountChar', () => {
  test.each<[string, string, string]>([
    ['', '2', '2'],
    ['2', '8', '28'],
    ['28', '.', '28.'],
    ['28.', '5', '28.5'],
    ['28.5', '0', '28.50'],
    ['', '.', '0.'],
    ['.', '5', '0.5'],
  ])('%s + %s -> %s', (current, char, expected) => {
    expect(appendAmountChar(current, char)).toBe(expected);
  });

  test.each<[string, string]>([
    ['28.50', '5'],   // 已两位小数
    ['28.', '.'],     // 已有小数点
    ['28.5', '.'],    // 已有小数点
    ['1234567', '8'], // 超过 7 位整数
    ['0', '5'],       // 开头 0 不应变成 05
  ])('拒绝 %s + %s', (current, char) => {
    expect(appendAmountChar(current, char)).toBe(current);
  });
});

test('退格', () => {
  expect(backspaceAmount('28.50')).toBe('28.5');
  expect(backspaceAmount('28.')).toBe('28');
  expect(backspaceAmount('2')).toBe('');
  expect(backspaceAmount('')).toBe('');
});
