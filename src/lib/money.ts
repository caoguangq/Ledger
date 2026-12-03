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

const MAX_INT_DIGITS = 7;

/**
 * 数字键盘逐字符输入：返回新的金额字符串。
 * 规则：整数最多 7 位、小数最多 2 位、只有一个小数点、开头 0 后不能再接数字。
 */
export function appendAmountChar(current: string, char: string): string {
  if (char === '.') {
    if (current.includes('.')) return current;
    if (current === '') return '0.';
    return `${current}.`;
  }
  if (!/^\d$/.test(char)) return current;

  const [intPart, fracPart] = current.split('.');
  if (current.includes('.')) {
    if ((fracPart ?? '').length >= 2) return current;
    // 小数点前为空时补 0，保持「0.5」这种完整写法
    return intPart === '' ? `0${current}${char}` : `${current}${char}`;
  }
  if (intPart === '0') return current;
  if (intPart === '' && char === '0') return '0';
  if (intPart.length >= MAX_INT_DIGITS) return current;
  return `${current}${char}`;
}

export function backspaceAmount(current: string): string {
  return current.slice(0, -1);
}
