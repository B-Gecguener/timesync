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
      '--c-faint': '#8A84A0',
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
      '--c-page': '#081316',
      '--c-muted': '#8FB4B8',
      '--c-faint': '#6F9196',
      '--c-well': '#050E11',
      '--c-well-hover': '#112328',
      '--c-surface': '#0B191D',
      '--c-header': '#081316',
      '--c-bar': '#091518',
      '--c-chip': '#11232A',
    },
    scene: {
      page: 'linear-gradient(160deg, #081316 0%, #0B1A1E 50%, #10252A 100%)',
      glow: 'radial-gradient(circle at 82% 20%, rgba(45, 212, 191, 0.09) 0%, transparent 52%)',
      sky: ['#091518', '#0D2428', '#14353A'],
      frame: '#040A0C',
      desk: '#030809',
      prop: '#040A0C',
      skyline: '#050F13',
      moon: '#BFF3EA',
      moonOpacity: 0.3,
      moonCut: '#0B1C20',
      rain: '#A7F3E6',
      vignette: 'rgba(2, 7, 9, 0.75)',
    },
  },
  {
    id: 'slate',
    name: 'Slate',
    vars: {
      '--c-page': '#121417',
      '--c-muted': '#A3ACB8',
      '--c-faint': '#86909C',
      '--c-well': '#0C0E10',
      '--c-well-hover': '#262A30',
      '--c-surface': '#1A1D21',
      '--c-header': '#131518',
      '--c-bar': '#15171A',
      '--c-chip': '#2A2F35',
    },
    scene: {
      page: 'linear-gradient(160deg, #121417 0%, #171A1E 50%, #1E2228 100%)',
      glow: 'radial-gradient(circle at 16% 84%, rgba(245, 158, 11, 0.10) 0%, transparent 60%), radial-gradient(circle at 82% 20%, rgba(148, 163, 184, 0.09) 0%, transparent 52%)',
      sky: ['#15181C', '#222831', '#343D49'],
      frame: '#08090B',
      desk: '#060708',
      prop: '#08090B',
      skyline: '#0D0F12',
      moon: '#E2E8F0',
      moonOpacity: 0.28,
      moonCut: '#1C2026',
      rain: '#CBD5E1',
      vignette: 'rgba(5, 6, 8, 0.72)',
    },
  },
];

// Gespeicherte Auswahl lesen (unbekannter oder fehlender Wert: erste Stimmung)
export const loadMoodIndex = () => {
  try {
    // "plum" gibt es nicht mehr: wer es gewählt hatte, bekommt jetzt "slate"
    const saved = localStorage.getItem(STORAGE_KEY);
    const id = saved === 'plum' ? 'slate' : saved;
    const index = MOODS.findIndex((mood) => mood.id === id);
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
