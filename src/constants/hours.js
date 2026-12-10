/*
 * Hours that can be voted on (1-hour steps) and quick presets for whole ranges.
 * Hour 18 means 18:00–19:00. The database accepts 0–23; the app shows 08:00–24:00.
 */

export const DAY_START = 8;
export const DAY_END = 24; // exklusiv: die letzte Stunde ist 23:00–24:00

export const HOURS = Array.from({ length: DAY_END - DAY_START }, (_, i) => DAY_START + i);

const range = (from, to) => HOURS.filter((h) => h >= from && h < to);

// Schnellauswahl für mehrere Tage oder einen ganzen Tag
export const HOUR_PRESETS = [
  { id: 'all', label: 'Ganzer Tag', hours: HOURS },
  { id: 'day', label: 'Tagsüber', hours: range(8, 18) },
  { id: 'evening', label: 'Abends', hours: range(18, 24) },
];

// Kürzel aus der Datenbank (get_space) <-> Status in der App
export const STATUS_FROM_CODE = { p: 'preferred', m: 'maybe', u: 'unavailable' };

export const formatHour = (hour) => `${String(hour).padStart(2, '0')}:00`;

// end ist exklusiv: [18, 22) wird zu "18–22 Uhr" (ein Format für die ganze App)
export const formatHourRange = (start, end) => `${start}–${end} Uhr`;

// Kurzform ohne "Uhr", z. B. "18–22" (Personen-Chips, mehrere Abschnitte)
export const formatHourRangeShort = (start, end) => `${start}–${end}`;

// Spanne einer Schnellauswahl, z. B. "18–24 Uhr"
export const formatPresetHours = (preset) =>
  formatHourRange(preset.hours[0], preset.hours[preset.hours.length - 1] + 1);

// Sortierte Stunden in zusammenhängende Abschnitte [start, end) zerlegen
export const toHourRuns = (hours) => {
  const sorted = [...hours].sort((a, b) => a - b);
  const runs = [];
  sorted.forEach((h) => {
    const last = runs[runs.length - 1];
    if (last && last[1] === h) last[1] = h + 1;
    else runs.push([h, h + 1]);
  });
  return runs;
};

// Beschreibt eine Stundenauswahl, z. B. "18–22 Uhr · 4 Std." oder "8–10, 18–20 Uhr · 4 Std."
export const describeHours = (hours) => {
  if (hours.length === 0) return '';
  const runs = toHourRuns(hours);
  // Geschütztes Leerzeichen: "6 Std." bricht nicht auseinander
  const total = `${hours.length}\u00A0Std.`;
  if (runs.length === 1) return `${formatHourRange(runs[0][0], runs[0][1])} · ${total}`;
  return `${runs.map(([a, b]) => formatHourRangeShort(a, b)).join(', ')} Uhr · ${total}`;
};
