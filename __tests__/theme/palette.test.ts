import { chartColor, CREAM_PALETTE, OTHER_COLOR } from '../../src/theme/palette';

test('内置分类映射到暖色纸本色板', () => {
  expect(chartColor('exp-food')).toBe('#C2703D');
  expect(chartColor('exp-transport')).toBe('#7E8B5A');
  expect(chartColor('exp-shopping')).toBe('#D89A62');
  expect(chartColor('inc-salary')).toBe('#6F8B83');
});

test('「其他」合并项用中性色', () => {
  expect(chartColor('__other__')).toBe(OTHER_COLOR);
  expect(OTHER_COLOR).toBe('#BFA98A');
});

test('未知分类确定性回退到色板', () => {
  expect(CREAM_PALETTE).toContain(chartColor('custom-xyz'));
  expect(chartColor('custom-xyz')).toBe(chartColor('custom-xyz'));
});

test('原型链属性名不被当作分类颜色', () => {
  for (const id of ['toString', 'constructor', '__proto__']) {
    const color = chartColor(id);
    expect(typeof color).toBe('string');
    expect(CREAM_PALETTE).toContain(color);
  }
});
