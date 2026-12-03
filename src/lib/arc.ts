import type { CategoryTotal } from '../db/types';

export interface DonutSegment {
  id: string;
  label: string;
  color: string;
  total_cents: number;
  /** 起始角度占比 0..1（从 12 点方向顺时针）。 */
  startFraction: number;
  /** 结束角度占比 0..1。 */
  endFraction: number;
}

/** 按金额占比切分环形图扇区；总额为 0 或无数据时返回空数组。 */
export function donutSegments(totals: CategoryTotal[]): DonutSegment[] {
  const sum = totals.reduce((acc, t) => acc + Math.max(0, t.total_cents), 0);
  if (sum <= 0) return [];

  let cursor = 0;
  return totals
    .filter((t) => t.total_cents > 0)
    .map((t) => {
      const startFraction = cursor;
      cursor += t.total_cents / sum;
      return {
        id: t.category_id,
        label: t.name,
        color: t.color,
        total_cents: t.total_cents,
        startFraction,
        endFraction: cursor,
      };
    })
    .map((segment, i, arr) =>
      i === arr.length - 1 ? { ...segment, endFraction: 1 } : segment,
    );
}
