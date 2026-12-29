import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import { subscribeForeground } from '@/autoBookkeeping/foreground';
import { autoBookkeepingNative } from '@/autoBookkeeping/native';
import { syncCaptures } from '@/autoBookkeeping/sync';
import { openDatabase } from '@/db/database';
import type { DB } from '@/db/types';
import { useTheme } from '@/theme/tokens';

interface DataValue {
  db: DB;
  /** 每次写操作后自增，页面用它触发重新查询。 */
  version: number;
  refresh: () => void;
}

const DataContext = createContext<DataValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const [db, setDb] = useState<DB | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setDb(null);
    setError(null);
    openDatabase()
      .then((opened) => {
        if (!cancelled) setDb(opened);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!db) return;
    let active = true;
    const run = () => {
      void syncCaptures(db)
        .then((result) => {
          if (active && result.changed) refresh();
        })
        .catch((error: unknown) => {
          console.warn('自动记账同步失败', error);
        });
    };
    run();
    const unsubscribe = autoBookkeepingNative.onCapture(run);
    const unsubscribeForeground = subscribeForeground(AppState, () => {
      // 回到前台无条件刷新一次：用户可能刚从系统设置开启/关闭了权限。
      refresh();
      run();
    });
    return () => {
      active = false;
      unsubscribe();
      unsubscribeForeground();
    };
  }, [db, refresh]);

  if (error) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Text style={[styles.title, { color: theme.text }]}>数据库打开失败</Text>
        <Text style={[styles.message, { color: theme.sub }]}>{error}</Text>
        <Pressable
          onPress={() => setAttempt((n) => n + 1)}
          style={({ pressed }) => [
            styles.retry,
            { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 },
          ]}>
          <Text style={styles.retryText}>重试</Text>
        </Pressable>
      </View>
    );
  }

  if (!db) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  return (
    <DataContext.Provider value={{ db, version, refresh }}>{children}</DataContext.Provider>
  );
}

export function useData(): DataValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData 必须在 DataProvider 内使用');
  return value;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: 17, fontWeight: '700' },
  message: { fontSize: 13, textAlign: 'center' },
  retry: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 12 },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
