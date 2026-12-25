import type { CaptureProvider, CaptureSource } from '../db/types';

export const PROVIDER_LABELS: Record<CaptureProvider, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
  unionpay: '云闪付',
  bank: '短信消费',
  other: '自动记账',
};

export const SOURCE_LABELS: Record<CaptureSource, string> = {
  accessibility: '无障碍',
  notification: '通知',
  sms: '短信',
};

const GENERIC_MERCHANTS = new Set([
  '微信',
  '微信支付',
  '微信收款助手',
  '支付宝',
  '云闪付',
  '服务通知',
  '自动记账',
]);

export function normalizeMerchant(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s·•:：()（）]/g, '');
}

export function isGenericMerchant(value: string): boolean {
  const normalized = normalizeMerchant(value);
  return normalized === '' || GENERIC_MERCHANTS.has(normalized);
}

export function displayMerchant(merchant: string, provider: CaptureProvider): string {
  const trimmed = merchant.trim();
  return trimmed === '' || isGenericMerchant(trimmed) ? PROVIDER_LABELS[provider] : trimmed;
}

export function captureNote(merchant: string, provider: CaptureProvider): string {
  return displayMerchant(merchant, provider).slice(0, 40);
}

export function sourceLabel(source: CaptureSource): string {
  return SOURCE_LABELS[source];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatCaptureTime(ms: number): string {
  const date = new Date(ms);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export interface PaymentIdentity {
  provider: CaptureProvider;
  amountCents: number;
  occurredAtMs: number;
  externalId: string;
  merchant: string;
}

const MATCH_WINDOW_MS = 120_000;

export function isSamePayment(a: PaymentIdentity, b: PaymentIdentity): boolean {
  if (a.provider !== b.provider || a.amountCents !== b.amountCents) return false;
  if (Math.abs(a.occurredAtMs - b.occurredAtMs) > MATCH_WINDOW_MS) return false;
  if (a.externalId !== '' && b.externalId !== '' && a.externalId !== b.externalId) return false;
  if (
    !isGenericMerchant(a.merchant) &&
    !isGenericMerchant(b.merchant) &&
    normalizeMerchant(a.merchant) !== normalizeMerchant(b.merchant)
  ) {
    return false;
  }
  return true;
}

const CATEGORY_HINTS: Array<{ categoryId: string; keywords: string[] }> = [
  {
    categoryId: 'exp-food',
    keywords: ['美团', '饿了么', '外卖', '餐饮', '饭店', '餐厅', '肯德基', '麦当劳', '星巴克', '瑞幸', '咖啡', '奶茶', '火锅', '烧烤'],
  },
  {
    categoryId: 'exp-transport',
    keywords: ['滴滴', '打车', '地铁', '公交', '铁路', '12306', '加油', '停车', '高速', '出租车', '网约车'],
  },
  {
    categoryId: 'exp-shopping',
    keywords: ['淘宝', '天猫', '京东', '拼多多', '唯品会', '超市', '便利店', '购物'],
  },
  { categoryId: 'exp-medical', keywords: ['药店', '医院', '诊所', '体检', '医药'] },
  { categoryId: 'exp-housing', keywords: ['房租', '物业', '水费', '电费', '水电', '燃气', '居住', '租房'] },
  { categoryId: 'exp-fun', keywords: ['电影', '游戏', '会员', '娱乐', 'KTV', 'ktv'] },
  { categoryId: 'exp-education', keywords: ['书店', '课程', '培训', '教育', '学费'] },
  { categoryId: 'exp-phone', keywords: ['话费', '流量', '宽带', '通讯'] },
  { categoryId: 'exp-travel', keywords: ['携程', '去哪儿', '机票', '酒店', '旅行', '景区'] },
  { categoryId: 'exp-gift', keywords: ['红包', '份子', '礼金', '人情'] },
  { categoryId: 'exp-daily', keywords: ['日用', '洗护', '纸巾', '家居'] },
];

function matchCategory(text: string): string | null {
  if (text === '') return null;
  const normalized = text.toLowerCase();
  for (const { categoryId, keywords } of CATEGORY_HINTS) {
    if (keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))) {
      return categoryId;
    }
  }
  return null;
}

export function suggestCategoryId(merchant: string, rawText = ''): string {
  return matchCategory(merchant.trim()) ?? matchCategory(rawText.trim()) ?? 'exp-other';
}
