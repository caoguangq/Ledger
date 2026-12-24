import { lightTheme, darkTheme, SERIF_FONT } from '../src/theme/tokens';

test('浅色奶油纸本 token 符合设计稿', () => {
  expect(lightTheme.bg).toBe('#F8F2E4');
  expect(lightTheme.card).toBe('#FFFDF6');
  expect(lightTheme.text).toBe('#3A3025');
  expect(lightTheme.sub).toBe('#8E7E69');
  expect(lightTheme.line).toBe('#E6D9C1');
  expect(lightTheme.accent).toBe('#C2703D');
  expect(lightTheme.accentSoft).toBe('#F4E7D6');
  expect(lightTheme.danger).toBe('#B0453A');
  expect(lightTheme.dangerSoft).toBe('#F6DAD3');
  expect(lightTheme.income).toBe('#5F7042');
  expect(lightTheme.paperDash).toBe('#D9C6A6');
});

test('深色奶油纸本 token 符合设计稿', () => {
  expect(darkTheme.bg).toBe('#1F1A15');
  expect(darkTheme.card).toBe('#2A241D');
  expect(darkTheme.text).toBe('#F3ECDF');
  expect(darkTheme.accent).toBe('#D98A55');
  expect(darkTheme.accentSoft).toBe('#3A2A1D');
  expect(darkTheme.danger).toBe('#E07A6A');
  expect(darkTheme.income).toBe('#A8BE7E');
  expect(darkTheme.paperDash).toBe('#4A3A2E');
});

test('SERIF_FONT 已定义', () => {
  expect(typeof SERIF_FONT).toBe('string');
  expect(SERIF_FONT.length).toBeGreaterThan(0);
});
