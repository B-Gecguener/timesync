/*
 * Safe access to localStorage, plus the key for "who am I in this space".
 * localStorage can throw (cookies/site data blocked, private mode): then values
 * are kept in memory until the page reloads instead of crashing the app.
 */
const memoryStore = new Map();

export const storage = {
  get(key) {
    if (memoryStore.has(key)) return memoryStore.get(key);
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
      memoryStore.delete(key);
    } catch {
      memoryStore.set(key, value);
    }
  },
  remove(key) {
    memoryStore.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // nichts zu tun
    }
  },
  // Alle Schlüssel mit diesem Anfang (für die einmalige Übernahme alter Anmeldungen)
  keysWithPrefix(prefix) {
    const keys = new Set([...memoryStore.keys()].filter((k) => k.startsWith(prefix)));
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) keys.add(k);
      }
    } catch {
      // nichts zu tun
    }
    return [...keys];
  },
};

// Anmeldung pro Space: { id, name, pin }
export const USER_KEY_PREFIX = 'tf_user_';
export const userKey = (slug) => `${USER_KEY_PREFIX}${slug}`;

// Name, unter dem man in diesem Space angemeldet ist (oder null)
export const readSavedName = (slug) => {
  try {
    return JSON.parse(storage.get(userKey(slug)))?.name || null;
  } catch {
    return null;
  }
};
