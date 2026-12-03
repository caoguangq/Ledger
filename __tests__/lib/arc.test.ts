import { donutSegments } from '../../src/lib/arc';

const t = (id: string, total_cents: number, color = '#10B981') => ({
  category_id: id, name: id, icon: 'x', color, total_cents,
});

test('扇区按金额比例切分并首尾闭合', () => {
  const segs = donutSegments([t('a', 500), t('b', 300), t('c', 200)]);
  expect(segs.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  expect(segs[0].startFraction).toBe(0);
  expect(segs[0].endFraction).toBe(0.5);
  expect(segs[1].endFraction).toBe(0.8);
  expect(segs[2].endFraction).toBe(1);
});

test('总额为 0 时返回空数组', () => {
  expect(donutSegments([])).toEqual([]);
  expect(donutSegments([t('a', 0)])).toEqual([]);
});

test('单分类独占整圈', () => {
  const segs = donutSegments([t('only', 1234)]);
  expect(segs).toHaveLength(1);
  expect(segs[0]).toMatchObject({ startFraction: 0, endFraction: 1, total_cents: 1234 });
});
