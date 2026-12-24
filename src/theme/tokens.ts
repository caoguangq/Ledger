import { Platform, useColorScheme } from 'react-native';

export const SERIF_FONT = Platform.select({ android: 'serif', default: 'Georgia' }) ?? 'serif';

export interface Theme {
  bg: string;
  card: string;
  text: string;
  sub: string;
  line: string;
  accent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  income: string;
  paperDash: string;
}

export const lightTheme: Theme = {
  bg: '#F8F2E4',
  card: '#FFFDF6',
  text: '#3A3025',
  sub: '#8E7E69',
  line: '#E6D9C1',
  accent: '#C2703D',
  accentSoft: '#F4E7D6',
  danger: '#B0453A',
  dangerSoft: '#F6DAD3',
  income: '#5F7042',
  paperDash: '#D9C6A6',
};

export const darkTheme: Theme = {
  bg: '#1F1A15',
  card: '#2A241D',
  text: '#F3ECDF',
  sub: '#A3927B',
  line: '#3A3029',
  accent: '#D98A55',
  accentSoft: '#3A2A1D',
  danger: '#E07A6A',
  dangerSoft: '#3A211D',
  income: '#A8BE7E',
  paperDash: '#4A3A2E',
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? darkTheme : lightTheme;
}
