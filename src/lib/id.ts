import * as Crypto from 'expo-crypto';

/** 流水/分类主键：随机 UUID。 */
export function newId(): string {
  return Crypto.randomUUID();
}
