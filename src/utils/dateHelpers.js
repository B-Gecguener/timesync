/*
 * Small helper functions: URL slugs for new groups, date and month conversion
 * in local time, date ranges for drag selection and German date formatting.
 */
// Hilfsfunktion für URL-Slugs inkl. deutscher Umlaute
export const generateSlug = (title) => {
  const clean = title
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40)
    .replace(/-$/, '');
  // Der Link schützt das Ansehen: 12 sichere Zufallszeichen (32 Zeichen, ohne l und o)
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => alphabet[n % 32]).join('');
  return `${clean || 'gruppe'}-${rand}`;
};

// Lokale Datums-Helfer (ohne UTC-Zeitzonenverschiebung)
export const toIsoDate = (year, monthIndex, day) => {
  const d = new Date(year, monthIndex, day);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dt}`;
};

export const parseIsoDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const toMonthKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

// Ungültige Werte (z. B. "03/2027" aus alten Spaces) fallen auf den aktuellen Monat zurück
export const parseMonthKey = (monthKey) => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey || '');
  if (!match) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, 1);
};

export const getDateRange = (startIso, endIso) => {
  const [fromIso, toIso] = startIso <= endIso ? [startIso, endIso] : [endIso, startIso];
  const start = parseIsoDate(fromIso);
  const end = parseIsoDate(toIso);
  const result = [];

  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cursor <= end) {
    result.push(toIsoDate(cursor.getFullYear(), cursor.getMonth(), cursor.getDate()));
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
};

// Formatierer nur einmal anlegen: das Erzeugen ist viel teurer als das Formatieren
const fullDateFormat = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const shortDateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const monthTitleFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

export const formatDateFull = (iso) => fullDateFormat.format(parseIsoDate(iso));

// "Do., 10. Dez." – das Jahr nur, wenn es nicht das laufende ist
const compactDateFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
export const formatDateCompact = (iso) => {
  const date = parseIsoDate(iso);
  return date.getFullYear() === new Date().getFullYear()
    ? compactDateFormat.format(date)
    : fullDateFormat.format(date);
};

export const formatDateShort = (iso) => shortDateFormat.format(parseIsoDate(iso));

export const formatMonthTitle = (date) => monthTitleFormat.format(date);

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
