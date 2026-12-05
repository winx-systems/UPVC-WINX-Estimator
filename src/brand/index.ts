// Single source of truth for WINX brand assets and colour tokens.
// Colours were sampled from the original logo files in /Branding (see docs/DECISIONS.md).
import logo256 from './assets/logo-256.png';
import logo512 from './assets/logo-512.png';
import wordmarkColor from './assets/wordmark-color.png';
import wordmarkWhite from './assets/wordmark-white.png';

export const BRAND = {
  productNameAr: 'وينكس للمقايسات',
  productNameEn: 'WINX Estimator Pro',
  company: 'WINX',
  taglineEn: 'Turning Your Vision into Reality',
  assets: { logo256, logo512, wordmarkColor, wordmarkWhite },
  colors: {
    teal900: '#0a3d40',
    teal800: '#0d5157',
    teal700: '#10646a',
    teal600: '#137a80', // primary (logo wordmark teal)
    teal500: '#1d8f95',
    teal400: '#3aa9ae',
    teal200: '#a9dadc',
    teal100: '#d6eeef',
    teal50: '#eef8f8',
    wood: '#a8612a', // logo wood accent
    woodLight: '#f6ebe1',
    silver: '#d0d0d0',
  },
} as const;
