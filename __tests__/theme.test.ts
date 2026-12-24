import { lightTheme, darkTheme } from '../src/theme/tokens';

test('浅色主题主色与背景符合设计稿', () => {
  expect(lightTheme.bg).toBe('#F4F6F8');
  expect(lightTheme.accent).toBe('#10B981');
});
test('深色主题主色符合设计稿', () => {
  expect(darkTheme.accent).toBe('#34D399');
  expect(darkTheme.bg).toBe('#0F1216');
});

test('hero token 符合设计稿', () => {
  expect(lightTheme.heroFrom).toBe('#047857');
  expect(lightTheme.heroTo).toBe('#059669');
  expect(lightTheme.heroPill).toBe('rgba(255,255,255,0.18)');
  expect(darkTheme.heroFrom).toBe('#065F46');
  expect(darkTheme.heroDangerFrom).toBe('#991B1B');
});
