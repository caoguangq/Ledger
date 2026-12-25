import type { AppStateStatus } from 'react-native';

export interface AppStateSource {
  addEventListener(
    type: 'change',
    listener: (state: AppStateStatus) => void,
  ): { remove(): void };
}

/** 订阅“回到前台”；AppState 从后台/失活转为 active 时触发。返回取消订阅函数。 */
export function subscribeForeground(source: AppStateSource, onForeground: () => void): () => void {
  const subscription = source.addEventListener('change', (state) => {
    if (state === 'active') onForeground();
  });
  return () => subscription.remove();
}
