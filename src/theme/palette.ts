import { OTHER_BUCKET_ID } from '../lib/stats';

export const CREAM_PALETTE = [
  '#C2703D',
  '#7E8B5A',
  '#D89A62',
  '#B08968',
  '#9C6B72',
  '#A98A4B',
  '#6F8B83',
  '#C99A79',
  '#8C7A5B',
  '#B0453A',
  '#D4A373',
  '#BFA98A',
] as const;

export const OTHER_COLOR = '#BFA98A';

const CATEGORY_COLORS: Record<string, string> = {
  'exp-food': '#C2703D',
  'exp-transport': '#7E8B5A',
  'exp-shopping': '#D89A62',
  'exp-daily': '#B08968',
  'exp-housing': '#9C6B72',
  'exp-fun': '#C99A79',
  'exp-medical': '#B0453A',
  'exp-education': '#A98A4B',
  'exp-gift': '#D4A373',
  'exp-travel': '#6F8B83',
  'exp-phone': '#8C7A5B',
  'exp-other': '#BFA98A',
  'inc-salary': '#6F8B83',
  'inc-bonus': '#A98A4B',
  'inc-invest': '#7E8B5A',
  'inc-redpacket': '#B0453A',
  'inc-other': '#8C7A5B',
};

/** 奶油纸本的图表暖色：内置分类走固定映射，未知分类按字符码确定回退。 */
export function chartColor(categoryId: string): string {
  if (categoryId === OTHER_BUCKET_ID) return OTHER_COLOR;
  // 用 hasOwnProperty 避免 toString / constructor 等原型链属性被当成颜色表项
  if (Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, categoryId)) {
    return CATEGORY_COLORS[categoryId];
  }

  let sum = 0;
  for (let i = 0; i < categoryId.length; i += 1) sum += categoryId.charCodeAt(i);
  return CREAM_PALETTE[sum % CREAM_PALETTE.length];
}
