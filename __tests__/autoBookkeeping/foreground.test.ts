import { subscribeForeground, type AppStateSource } from '../../src/autoBookkeeping/foreground';
import type { AppStateStatus } from 'react-native';

test('subscribeForeground 只在 active 时回调并返回取消订阅', () => {
  let listener: ((state: AppStateStatus) => void) | null = null;
  const remove = jest.fn();
  const source: AppStateSource = {
    addEventListener: jest.fn((_type, cb) => {
      listener = cb;
      return { remove };
    }),
  };
  const onForeground = jest.fn();
  const off = subscribeForeground(source, onForeground);

  expect(source.addEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  listener!('background');
  listener!('inactive');
  expect(onForeground).not.toHaveBeenCalled();
  listener!('active');
  expect(onForeground).toHaveBeenCalledTimes(1);
  off();
  expect(remove).toHaveBeenCalledTimes(1);
});
