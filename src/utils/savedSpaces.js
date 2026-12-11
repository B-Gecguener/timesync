/*
 * "Deine Spaces": the list of spaces this browser has opened, created or joined.
 * Stored in localStorage under tf_spaces as [{ slug, title, hasPin, lastOpened, expired }].
 * Who you are in each space is not stored here but read from tf_user_<slug>, so
 * logging out shows "nicht angemeldet" without touching this list.
 */
import { storage, userKey, USER_KEY_PREFIX } from './storage';

const LIST_KEY = 'tf_spaces';
// Obergrenze, damit die Liste nicht unbegrenzt wächst (älteste fallen raus)
const MAX_ENTRIES = 50;

// Seiten-interne Benachrichtigung, damit alle Stellen der App dieselbe Liste zeigen
const listeners = new Set();
export const subscribeSavedSpaces = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const notify = () => listeners.forEach((fn) => fn());

const isValidEntry = (e) => e && typeof e.slug === 'string' && e.slug.length > 0;

const write = (list) => {
  storage.set(LIST_KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
  notify();
};

// Einmalig: Spaces aus alten Anmeldungen (tf_user_*) übernehmen, damit bestehende
// Nutzer ihre Spaces sofort sehen. Titel kennt nur der Server, er wird nachgeladen.
const migrate = () => {
  const list = storage
    .keysWithPrefix(USER_KEY_PREFIX)
    .map((key) => ({
      slug: key.slice(USER_KEY_PREFIX.length),
      title: '',
      hasPin: false,
      lastOpened: 0,
      expired: false,
    }))
    .filter(isValidEntry);
  storage.set(LIST_KEY, JSON.stringify(list));
  return list;
};

export const loadSavedSpaces = () => {
  const raw = storage.get(LIST_KEY);
  if (raw === null) return migrate();
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidEntry) : [];
  } catch {
    return [];
  }
};

// Space eintragen oder aktualisieren. touch: als zuletzt geöffnet markieren
export const saveSpace = ({ slug, title, hasPin }, { touch = true } = {}) => {
  if (!slug) return;
  const list = loadSavedSpaces();
  const existing = list.find((e) => e.slug === slug);
  const entry = {
    slug,
    title: title ?? existing?.title ?? '',
    hasPin: hasPin ?? existing?.hasPin ?? false,
    lastOpened: touch ? Date.now() : existing?.lastOpened ?? 0,
    expired: false,
  };
  write([entry, ...list.filter((e) => e.slug !== slug)].sort((a, b) => b.lastOpened - a.lastOpened));
};

// Space existiert auf dem Server nicht mehr (nach 90 Tagen ohne Aktivität gelöscht)
export const markSpaceExpired = (slug) => {
  const list = loadSavedSpaces();
  if (!list.some((e) => e.slug === slug && !e.expired)) return;
  write(list.map((e) => (e.slug === slug ? { ...e, expired: true } : e)));
};

// Aus der Liste entfernen und die Anmeldung vergessen. Gibt zurück, was zum
// Rückgängigmachen gebraucht wird.
export const removeSavedSpace = (slug) => {
  const list = loadSavedSpaces();
  const index = list.findIndex((e) => e.slug === slug);
  if (index === -1) return null;
  const login = storage.get(userKey(slug));
  storage.remove(userKey(slug));
  write(list.filter((e) => e.slug !== slug));
  return { entry: list[index], index, login };
};

export const restoreSavedSpace = ({ entry, index, login }) => {
  const list = loadSavedSpaces().filter((e) => e.slug !== entry.slug);
  list.splice(Math.min(index, list.length), 0, entry);
  if (login) storage.set(userKey(entry.slug), login);
  write(list);
};

// Ganze Liste leeren (inklusive gespeicherter Anmeldungen und PINs in diesem Browser)
export const clearSavedSpaces = () => {
  loadSavedSpaces().forEach((e) => storage.remove(userKey(e.slug)));
  storage.keysWithPrefix(USER_KEY_PREFIX).forEach((k) => storage.remove(k));
  write([]);
};

// Lesbarer Name, solange der echte Titel noch nicht geladen ist
// ("sommerurlaub-2027-ab12cd34ef56" -> "sommerurlaub 2027")
export const fallbackTitle = (slug) =>
  slug.replace(/-[a-z0-9]{12}$/, '').replace(/-/g, ' ') || slug;

// "vor 2 Stunden", "gestern", "vor 3 Wochen"
const rtf = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });
export const formatLastOpened = (timestamp, now = Date.now()) => {
  if (!timestamp) return '';
  const minutes = Math.round((now - timestamp) / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return rtf.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return rtf.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 7) return rtf.format(-days, 'day');
  if (days < 30) return rtf.format(-Math.round(days / 7), 'week');
  if (days < 365) return rtf.format(-Math.round(days / 30), 'month');
  return rtf.format(-Math.round(days / 365), 'year');
};
