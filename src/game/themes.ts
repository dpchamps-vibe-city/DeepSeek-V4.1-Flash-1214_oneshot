import type { ThemeId } from './levels';

export interface ThemeSpec {
  id: ThemeId;
  label: string;
  accent: string;
  accentSoft: string;
  fog: string;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  particleColor: string;
  particleOpacity: number;
  particleKind: 'pollen' | 'leaves' | 'snow' | 'stars';
  bgmTranspose: number;
}

export const THEMES: Record<ThemeId, ThemeSpec> = {
  meadow: {
    id: 'meadow',
    label: 'Dewdrop morning',
    accent: '#f7b84b',
    accentSoft: '#ffe3a6',
    fog: '#d4ecf0',
    sunColor: '#fff0cc',
    sunIntensity: 3.0,
    hemiSky: '#dff4ff',
    hemiGround: '#d59c7e',
    hemiIntensity: 1.75,
    particleColor: '#fff3b8',
    particleOpacity: 0.75,
    particleKind: 'pollen',
    bgmTranspose: 0,
  },
  breeze: {
    id: 'breeze',
    label: 'Bright blue morning',
    accent: '#62c8f0',
    accentSoft: '#c4efff',
    fog: '#c9e9f4',
    sunColor: '#fff5dd',
    sunIntensity: 3.05,
    hemiSky: '#d9f3ff',
    hemiGround: '#cfa07f',
    hemiIntensity: 1.78,
    particleColor: '#ffffff',
    particleOpacity: 0.65,
    particleKind: 'pollen',
    bgmTranspose: 2,
  },
  golden: {
    id: 'golden',
    label: 'Golden hour',
    accent: '#ff9d5c',
    accentSoft: '#ffd39b',
    fog: '#f4b98d',
    sunColor: '#ffc57d',
    sunIntensity: 3.3,
    hemiSky: '#ffd7ba',
    hemiGround: '#a96560',
    hemiIntensity: 1.65,
    particleColor: '#ffd27a',
    particleOpacity: 0.8,
    particleKind: 'leaves',
    bgmTranspose: -2,
  },
  frost: {
    id: 'frost',
    label: 'Alpenglow dusk',
    accent: '#a9c8ff',
    accentSoft: '#e2e9ff',
    fog: '#c2c4e4',
    sunColor: '#ffd9d7',
    sunIntensity: 2.85,
    hemiSky: '#dfe6ff',
    hemiGround: '#8d8fc0',
    hemiIntensity: 1.72,
    particleColor: '#ffffff',
    particleOpacity: 0.85,
    particleKind: 'snow',
    bgmTranspose: -4,
  },
  aurora: {
    id: 'aurora',
    label: 'Aurora night',
    accent: '#6ff0c4',
    accentSoft: '#bdfbe6',
    fog: '#3b4a8e',
    sunColor: '#b6dcff',
    sunIntensity: 2.55,
    hemiSky: '#8aa6ff',
    hemiGround: '#5c4b90',
    hemiIntensity: 1.75,
    particleColor: '#9ff7db',
    particleOpacity: 0.8,
    particleKind: 'stars',
    bgmTranspose: 3,
  },
  summit: {
    id: 'summit',
    label: 'Starlit summit',
    accent: '#ffd76b',
    accentSoft: '#fff0bd',
    fog: '#443b84',
    sunColor: '#e8d8ff',
    sunIntensity: 2.6,
    hemiSky: '#a6b2ff',
    hemiGround: '#66528f',
    hemiIntensity: 1.78,
    particleColor: '#ffe9a8',
    particleOpacity: 0.9,
    particleKind: 'stars',
    bgmTranspose: 5,
  },
};

export const LEVEL_ACCENTS = [
  '#f7b84b',
  '#61c6ef',
  '#ff9558',
  '#b2c7ff',
  '#77efc6',
  '#ffd76b',
];
