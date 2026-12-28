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
    .replace(/[（(]\s*[*＊][^)）]*[)）]/g, '')
    .replace(/[\s·•:：()（）\-—_]/g, '')
    .replace(/^(扫二维码付款给|扫二维码付款|二维码付款给|二维码付款|扫码付款给|扫码付款|付款给|转账给|收款方|商户)/, '');
}

export function isGenericMerchant(value: string): boolean {
  const normalized = normalizeMerchant(value);
  // 单字商户名基本是 OCR 噪声（如「收)」「月」），不能用来区分付款。
  return normalized.length < 2 || GENERIC_MERCHANTS.has(normalized);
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
  if (a.externalId !== '' && a.externalId === b.externalId) return true;
  if (
    !isGenericMerchant(a.merchant) &&
    !isGenericMerchant(b.merchant) &&
    normalizeMerchant(a.merchant) !== normalizeMerchant(b.merchant)
  ) {
    return false;
  }
  return true;
}

/** 自动记账识别到的订单不猜测分类，统一先归到「其他」，由用户在待确认或账本里自行调整。 */
export function suggestCategoryId(_merchant: string, _rawText = ''): string {
  return 'exp-other';
}
