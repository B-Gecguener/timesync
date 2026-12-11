/*
 * The list of saved spaces ("Deine Spaces") as React state. Stays in sync with
 * changes from this page and from other open tabs, and fills in titles of spaces
 * taken over from old logins (those only had the slug).
 */
import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import {
  loadSavedSpaces,
  subscribeSavedSpaces,
  saveSpace,
  markSpaceExpired,
} from '../utils/savedSpaces';

export default function useSavedSpaces() {
  const [spaces, setSpaces] = useState(loadSavedSpaces);

  useEffect(() => {
    const reload = () => setSpaces(loadSavedSpaces());
    const unsubscribe = subscribeSavedSpaces(reload);
    // Änderungen aus anderen Tabs
    const onStorage = (e) => {
      if (e.key === null || e.key === 'tf_spaces' || e.key.startsWith('tf_user_')) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // Fehlende Titel einmal nachladen (nur Einträge aus der Übernahme alter Anmeldungen)
  const missingTitles = spaces
    .filter((s) => !s.title && !s.expired)
    .map((s) => s.slug)
    .join(',');
  useEffect(() => {
    if (!missingTitles) return;
    let cancelled = false;
    missingTitles.split(',').forEach(async (slug) => {
      try {
        const { data, error } = await supabase.rpc('get_space', { p_slug: slug });
        if (cancelled || error) return;
        if (data) saveSpace({ slug, title: data.title, hasPin: data.has_pin }, { touch: false });
        else markSpaceExpired(slug);
      } catch {
        // offline: beim nächsten Mal erneut versuchen
      }
    });
    return () => {
      cancelled = true;
    };
  }, [missingTitles]);

  return spaces;
}
