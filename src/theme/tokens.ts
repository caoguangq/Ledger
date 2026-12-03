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
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
