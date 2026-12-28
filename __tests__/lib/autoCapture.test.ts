import {
  PROVIDER_LABELS,
  displayMerchant,
  captureNote,
  isGenericMerchant,
  normalizeMerchant,
  isSamePayment,
  suggestCategoryId,
  sourceLabel,
  formatCaptureTime,
} from '../../src/lib/autoCapture';

test('渠道与商户展示', () => {
  expect(PROVIDER_LABELS.wechat).toBe('微信支付');
  expect(PROVIDER_LABELS.alipay).toBe('支付宝');
  expect(PROVIDER_LABELS.bank).toBe('短信消费');
  expect(displayMerchant('', 'wechat')).toBe('微信支付');
  expect(displayMerchant('美团', 'wechat')).toBe('美团');
  expect(captureNote(' 美团 ', 'wechat')).toBe('美团');
  expect(captureNote('', 'alipay')).toBe('支付宝');
  expect(captureNote('微信支付', 'wechat')).toBe('微信支付');
  expect(sourceLabel('accessibility')).toBe('无障碍');
  expect(sourceLabel('notification')).toBe('通知');
  expect(sourceLabel('sms')).toBe('短信');
  expect(formatCaptureTime(new Date(2026, 11, 25, 14, 20).getTime())).toBe('12月25日 14:20');
});

test('通用商户与归一化', () => {
  expect(isGenericMerchant('')).toBe(true);
  expect(isGenericMerchant('微信支付')).toBe(true);
  expect(isGenericMerchant('支付宝')).toBe(true);
  expect(isGenericMerchant('服务通知')).toBe(true);
  expect(isGenericMerchant('美团')).toBe(false);
  expect(isGenericMerchant('收)')).toBe(true);
  expect(isGenericMerchant('月')).toBe(true);
  expect(normalizeMerchant(' 美团 · 外卖 ')).toBe('美团外卖');
  expect(normalizeMerchant('曹红(*红)')).toBe('曹红');
  expect(normalizeMerchant('扫二维码付款-给曹红')).toBe('曹红');
  expect(normalizeMerchant('转账给张三')).toBe('张三');
});

test('isSamePayment 规则', () => {
  const base = { provider: 'wechat' as const, amountCents: 2850, occurredAtMs: 1_000_000, externalId: '', merchant: '美团' };
  expect(isSamePayment(base, { ...base, occurredAtMs: base.occurredAtMs + 30_000, merchant: '' })).toBe(true);
  expect(isSamePayment(base, { ...base, occurredAtMs: base.occurredAtMs + 121_000 })).toBe(false);
  expect(isSamePayment(base, { ...base, amountCents: 2851 })).toBe(false);
  expect(isSamePayment(base, { ...base, provider: 'alipay' })).toBe(false);
  expect(isSamePayment(base, { ...base, merchant: '饿了么' })).toBe(false);
  expect(isSamePayment(base, { ...base, merchant: '微信支付' })).toBe(true);
  expect(isSamePayment({ ...base, merchant: '收)' }, { ...base, merchant: '誉道食堂（慧谷店）' })).toBe(true);
  expect(isSamePayment({ ...base, externalId: 'A', merchant: '美团' }, { ...base, externalId: 'A', merchant: '饿了么' })).toBe(true);
  expect(
    isSamePayment(
      { ...base, merchant: '曹红(*红)' },
      { ...base, occurredAtMs: base.occurredAtMs + 5_000, merchant: '扫二维码付款-给曹红' },
    ),
  ).toBe(true);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: 'B' })).toBe(false);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: 'A' })).toBe(true);
  expect(isSamePayment({ ...base, externalId: 'A' }, { ...base, externalId: '' })).toBe(true);
});

test('suggestCategoryId 统一归为其他', () => {
  expect(suggestCategoryId('美团')).toBe('exp-other');
  expect(suggestCategoryId('滴滴出行')).toBe('exp-other');
  expect(suggestCategoryId('淘宝')).toBe('exp-other');
  expect(suggestCategoryId('某个不认识的小店')).toBe('exp-other');
  expect(suggestCategoryId('', '在美团外卖下单')).toBe('exp-other');
});
