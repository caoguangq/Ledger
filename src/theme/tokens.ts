import { useColorScheme } from 'react-native';

export interface Theme {
  bg: string;
  card: string;
  text: string;
  sub: string;
  line: string;
  accent: string;
  accentSoft: string;
  danger: string;
  income: string;
  heroFrom: string;
  heroTo: string;
  heroText: string;
  heroSub: string;
  heroTrack: string;
  heroFill: string;
  heroPill: string;
  heroDangerFrom: string;
  heroDangerTo: string;
}

export const lightTheme: Theme = {
  bg: '#F4F6F8',
  card: '#FFFFFF',
  text: '#0F172A',
  sub: '#7C8595',
  line: '#EAEDF1',
  accent: '#10B981',
  accentSoft: '#E6F8F1',
  danger: '#DC2626',
  income: '#3B82F6',
  heroFrom: '#047857',
  heroTo: '#059669',
  heroText: '#FFFFFF',
  heroSub: 'rgba(255,255,255,0.82)',
  heroTrack: 'rgba(255,255,255,0.28)',
  heroFill: '#FFFFFF',
  heroPill: 'rgba(255,255,255,0.18)',
  heroDangerFrom: '#B91C1C',
  heroDangerTo: '#DC2626',
};

export const darkTheme: Theme = {
  bg: '#0F1216',
  card: '#181C22',
  text: '#F2F4F8',
  sub: '#8B90A0',
  line: '#242732',
  accent: '#34D399',
  accentSoft: '#16261F',
  danger: '#F87171',
  income: '#60A5FA',
  heroFrom: '#065F46',
  heroTo: '#059669',
  heroText: '#FFFFFF',
  heroSub: 'rgba(255,255,255,0.82)',
  heroTrack: 'rgba(255,255,255,0.28)',
  heroFill: '#FFFFFF',
  heroPill: 'rgba(255,255,255,0.18)',
  heroDangerFrom: '#991B1B',
  heroDangerTo: '#DC2626',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
