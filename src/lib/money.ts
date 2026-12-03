const AMOUNT_PATTERN = /^(\d{0,7})(\.\d{0,2})?$/;

/**
 * 把用户输入的金额字符串转成分（整数）。
 * 合法：最多 7 位整数、最多 2 位小数、至少有一位数字、结果必须 > 0。
 * 不合法返回 null。禁止用 parseFloat * 100，避免浮点误差。
 */
export function parseAmountToCents(input: string): number | null {
  if (typeof input !== 'string') return null;
  // 前后空格视为非法：避免「 28 」这类粘贴内容被静默接受。
  if (input !== input.trim()) return null;
  if (!AMOUNT_PATTERN.test(input)) return null;

  const [intPart, fracPart = ''] = input.split('.');
  if (intPart === '' && fracPart === '') return null;

  const centsText = `${intPart.padStart(1, '0')}${fracPart.padEnd(2, '0')}`;
  const cents = Number(centsText);
  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

export function formatCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const yuan = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, '0');
  const grouped = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${grouped}.${fraction}`;
}

export function formatCentsPlain(cents: number): string {
  const abs = Math.abs(Math.trunc(cents));
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export function formatCentsInput(cents: number): string {
  const abs = Math.abs(Math.trunc(cents));
  return `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
