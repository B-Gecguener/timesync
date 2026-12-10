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
      // Überschriften über der Ergebnisliste ("Beste Zeitfenster"), überall gleich gut lesbar
      '--c-section': '#C5C1D1',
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
    // Grün wie das Display des ersten Game Boy (Oliv). Früher "Dusk Teal", dann "Moss".
    // Dunkle Karten und helle Nebentexte, damit Text und Abstimmungsfarben gut lesbar bleiben
    id: 'gameboy',
    name: 'Game Boy',
    vars: {
      '--c-page': '#152210',
      '--c-muted': '#BFD196',
      '--c-faint': '#9EB277',
      '--c-well': '#080F06',
      '--c-well-hover': '#1D3016',
      '--c-surface': '#0E180A',
      '--c-header': '#0E180A',
      '--c-bar': '#0F1A0B',
      '--c-chip': '#24391B',
      // Überschriften über der Ergebnisliste ("Beste Zeitfenster"), überall gleich gut lesbar
      '--c-section': '#C4D69A',
    },
    scene: {
      page: 'linear-gradient(160deg, #131F0E 0%, #182A12 50%, #1F3517 100%)',
      glow: 'none',
      sky: ['#17280F', '#22391A', '#306230'],
      frame: '#070D05',
      desk: '#050A04',
      prop: '#070D05',
      skyline: '#0D1A09',
      moon: '#C9DC6A',
      moonOpacity: 0.34,
      moonCut: '#1C3015',
      rain: '#C9DC8A',
      vignette: 'rgba(5, 9, 3, 0.68)',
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
      // Überschriften über der Ergebnisliste ("Beste Zeitfenster"), überall gleich gut lesbar
      '--c-section': '#BFC5CD',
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
    // Umbenannte Stimmungen: "plum" ist jetzt "slate", "teal" und "moss" sind jetzt "gameboy"
    const RENAMED = { plum: 'slate', teal: 'gameboy', moss: 'gameboy' };
    const saved = localStorage.getItem(STORAGE_KEY);
    const id = RENAMED[saved] || saved;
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
