import { Ionicons } from '@expo/vector-icons';
import { Tabs, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; title: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'index', title: '首页', icon: 'home-outline', activeIcon: 'home' },
  { name: 'stats', title: '统计', icon: 'pie-chart-outline', activeIcon: 'pie-chart' },
  { name: 'search', title: '搜索', icon: 'search-outline', activeIcon: 'search' },
  { name: 'settings', title: '设置', icon: 'settings-outline', activeIcon: 'settings' },
];

export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: theme.accent,
          tabBarInactiveTintColor: theme.sub,
          tabBarStyle: {
            backgroundColor: theme.card,
            borderTopColor: theme.line,
            height: 58 + insets.bottom,
            paddingBottom: insets.bottom,
            paddingTop: 6,
          },
          tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        }}>
        {TABS.map((tab, i) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: tab.title,
              tabBarIcon: ({ color, focused, size }) => (
                <Ionicons name={focused ? tab.activeIcon : tab.icon} size={size} color={typeof color === 'string' ? color : theme.sub} />
              ),
              // 中间留出悬浮按钮的位置：4 个 Tab 中第 2、3 个之间
              tabBarItemStyle: i >= 2 ? { marginLeft: 22 } : undefined,
            }}
          />
        ))}
      </Tabs>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="记一笔"
        onPress={() => {
          if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          router.push('/add');
        }}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.accent,
            bottom: insets.bottom + 28,
            opacity: pressed ? 0.85 : 1,
          },
        ]}>
        <Ionicons name="add" size={26} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
