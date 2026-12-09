/*
 * The three dark moods you can cycle through with the header button.
 * vars: colours for cards, inputs and text (set as CSS variables on the page).
 * scene: colours for the background gradient and the window illustration.
 */

const STORAGE_KEY = 'tf_mood';

export const MOODS = [
  {
    id: 'night',
    name: 'Rainy Night',
    vars: {
      '--c-page': '#12111C',
      '--c-muted': '#9E98B3',
      '--c-faint': '#6E6882',
      '--c-well': '#0D0C14',
      '--c-well-hover': '#222034',
      '--c-surface': '#171624',
      '--c-header': '#13121E',
      '--c-bar': '#141320',
      '--c-chip': '#262338',
    },
    scene: {
      page: 'linear-gradient(160deg, #12111C 0%, #171525 50%, #1E1B2E 100%)',
      glow: 'radial-gradient(circle at 16% 84%, rgba(245, 158, 11, 0.14) 0%, rgba(245, 158, 11, 0.04) 36%, transparent 66%), radial-gradient(circle at 82% 20%, rgba(129, 140, 248, 0.08) 0%, transparent 52%)',
      sky: ['#161526', '#221F38', '#2C2645'],
      frame: '#0B0A12',
      desk: '#09080F',
      prop: '#0A0910',
      skyline: '#0E0D17',
      moon: '#FDE68A',
      moonOpacity: 0.28,
      moonCut: '#181729',
      rain: '#C7D2FE',
      vignette: 'rgba(8, 7, 14, 0.72)',
    },
  },
  {
    id: 'teal',
    name: 'Dusk Teal',
    vars: {
      '--c-page': '#0B1A1F',
      '--c-muted': '#8FB4B8',
      '--c-faint': '#6F9196',
      '--c-well': '#071318',
      '--c-well-hover': '#173038',
      '--c-surface': '#0F2328',
      '--c-header': '#0B1A1F',
      '--c-bar': '#0C1D22',
      '--c-chip': '#17313A',
    },
    scene: {
      page: 'linear-gradient(160deg, #0B1A1F 0%, #0F2429 50%, #16333A 100%)',
      glow: 'radial-gradient(circle at 16% 84%, rgba(245, 158, 11, 0.13) 0%, rgba(245, 158, 11, 0.04) 36%, transparent 66%), radial-gradient(circle at 82% 20%, rgba(45, 212, 191, 0.11) 0%, transparent 52%)',
      sky: ['#0C1D22', '#123238', '#1C4A50'],
      frame: '#050E10',
      desk: '#040B0D',
      prop: '#050E10',
      skyline: '#07151A',
      moon: '#BFF3EA',
      moonOpacity: 0.3,
      moonCut: '#0F272C',
      rain: '#A7F3E6',
      vignette: 'rgba(3, 10, 12, 0.72)',
    },
  },
  {
    id: 'plum',
    name: 'Rose Plum',
    vars: {
      '--c-page': '#190F1C',
      '--c-muted': '#BBA1BF',
      '--c-faint': '#96799B',
      '--c-well': '#120A16',
      '--c-well-hover': '#35203D',
      '--c-surface': '#24142A',
      '--c-header': '#190E1D',
      '--c-bar': '#1B0F20',
      '--c-chip': '#3A2243',
    },
    scene: {
      page: 'linear-gradient(160deg, #190F1C 0%, #221228 50%, #2E1832 100%)',
      glow: 'radial-gradient(circle at 16% 84%, rgba(245, 158, 11, 0.16) 0%, rgba(245, 158, 11, 0.05) 36%, transparent 66%), radial-gradient(circle at 82% 20%, rgba(244, 114, 182, 0.13) 0%, transparent 52%)',
      sky: ['#1D1024', '#3B1C3D', '#6B2F4C'],
      frame: '#0D060F',
      desk: '#0A040C',
      prop: '#0D060F',
      skyline: '#14081A',
      moon: '#FBCFE8',
      moonOpacity: 0.32,
      moonCut: '#2A1530',
      rain: '#F9C5E0',
      vignette: 'rgba(10, 4, 12, 0.72)',
    },
  },
];

// Gespeicherte Auswahl lesen (unbekannter oder fehlender Wert: erste Stimmung)
export const loadMoodIndex = () => {
  try {
    const index = MOODS.findIndex((mood) => mood.id === localStorage.getItem(STORAGE_KEY));
    return index >= 0 ? index : 0;
  } catch {
    return 0;
  }
};

export const saveMood = (id) => {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // z. B. privater Modus: die Auswahl wird dann nur nicht gemerkt
  }
};
