import type { TxType } from '../db/types';
import { formatCentsPlain } from './money';

export interface CsvRow {
  date: string;
  type: TxType;
  category: string;
  amount_cents: number;
  note: string;
}

const CSV_HEADER = '日期,类型,分类,金额,备注';
const TYPE_LABEL: Record<TxType, string> = { expense: '支出', income: '收入' };

/** 含逗号、双引号、换行时用双引号包裹，内部双引号双写。 */
export function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildCsv(rows: CsvRow[]): string {
  const lines = [CSV_HEADER];
  for (const row of rows) {
    lines.push(
      [
        csvEscape(row.date),
        TYPE_LABEL[row.type],
        csvEscape(row.category),
        formatCentsPlain(row.amount_cents),
        csvEscape(row.note),
      ].join(','),
    );
  }
  // BOM 让 Excel 按 UTF-8 打开中文
  return `\uFEFF${lines.join('\n')}\n`;
}
