import { isOtherBucket, OTHER_BUCKET_ID } from '../../src/lib/stats';

test('合并项「其他」不是真实分类，不可用于筛选跳转', () => {
  expect(isOtherBucket(OTHER_BUCKET_ID)).toBe(true);
  expect(isOtherBucket('exp-food')).toBe(false);
  expect(isOtherBucket(null)).toBe(false);
});
