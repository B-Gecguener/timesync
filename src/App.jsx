/*
 * Main component: holds the app's central state and connects all other parts.
 * - Loads the group named in the URL (?space=...); without one, shows the create form
 * - Creates groups, handles joining and saves votes (Supabase functions)
 * - Reloads in the background when someone else makes a change (Realtime Broadcast)
 * - Remembers who you are in each group (localStorage, including the group PIN)
 * - Remembers which groups this browser has opened ("Deine Spaces" on the start page)
 * - Calculates the ranking of the best upcoming time slots (1-hour steps)
 * - Renders the header, group info, join form, results and error screens
 */
import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  Calendar, Share2, Check, AlertCircle,
  CloudRain, Gamepad2, Mountain, Loader2, RefreshCw, SlidersHorizontal, Filter, ChevronLeft
} from 'lucide-react';
import { supabase } from './supabaseClient';
import {
  generateSlug,
  parseIsoDate,
  toIsoDate,
  toMonthKey,
  parseMonthKey,
} from './utils/dateHelpers';
import { STATUS_FROM_CODE } from './constants/hours';
import { voteKey, indexVotes, computeRanking, isSameRank } from './utils/availability';
import { MOODS, loadMoodIndex, saveMood } from './constants/moods';
import TwilightBackground from './components/TwilightBackground';
import CreateSpaceForm from './components/CreateSpaceForm';
import CalendarGrid from './components/CalendarGrid';
import ResultCard from './components/ResultCard';
import SavedSpacesList from './components/SavedSpacesList';
import useSavedSpaces from './hooks/useSavedSpaces';
import { storage, userKey } from './utils/storage';
import { saveSpace, markSpaceExpired, removeSavedSpace } from './utils/savedSpaces';

// Symbol im Mood-Knopf, passend zur Stimmung (nach id, nicht nach Position in der Liste)
const MOOD_ICONS = { night: CloudRain, gameboy: Gamepad2, slate: Mountain };

// So viele Ergebnis-Karten auf einmal (beide Gruppen zusammen); "Mehr anzeigen" holt so viele dazu
const RESULTS_STEP = 5;

// Wahl für "mindestens so lang" über der Ergebnisliste (Stunden)
const MIN_HOURS_OPTIONS = [1, 2, 3, 4];

// So viele Teilnehmer-Kürzel im Space-Kopf, der Rest wird als "+N" zusammengefasst
const MAX_AVATARS = 5;

// Platzhalter, solange kein Space geöffnet ist (Startseite)
const NO_SPACE = { id: null, slug: '', title: '', participants: [], votes: {} };

const SERVER_ERRORS = {
  bad_pin: 'Falsche Space-PIN.',
  locked: 'Zu viele falsche PIN-Versuche. Bitte in 15 Minuten erneut versuchen.',
  not_found: 'Dieser Space existiert nicht mehr.',
  unknown_participant: 'Bitte melde dich neu an.',
  // Grenzen aus supabase/add-limits.sql
  ts_too_long: 'Die Eingabe ist zu lang.',
  ts_too_many_spaces: 'Gerade können keine neuen Spaces erstellt werden. Bitte später erneut versuchen.',
  ts_group_full: 'Dieser Space ist voll (maximal 40 Personen).',
  ts_vote_limit: 'Du hast die maximale Anzahl an Tagen erreicht (750).',
  ts_date_too_far: 'Dieser Tag liegt zu weit in der Zukunft.',
};

// Datenbankfehler wie "ts_group_full" wiedererkennen
const limitCode = (err) =>
  Object.keys(SERVER_ERRORS).find((code) => code.startsWith('ts_') && err?.message?.includes(code));

// Antwort von get_space / create_space in den UI-State übersetzen.
// Stimmen kommen pro Person und Tag als { "18": "p", ... } und werden zu
// einzelnen Einträgen "datum_stunde_person" -> Status.
const toSpace = (data) => {
  const votes = {};
  data.votes.forEach((v) => {
    Object.entries(v.hours || {}).forEach(([hour, code]) => {
      const status = STATUS_FROM_CODE[code];
      if (status) votes[voteKey(v.date_iso, Number(hour), v.participant_id)] = status;
    });
  });
  return {
    id: data.id,
    slug: data.slug,
    title: data.title,
    description: data.description || '',
    hasPin: data.has_pin,
    startMonth: data.start_month,
    participants: data.participants,
    votes,
  };
};

// storage und userKey: siehe utils/storage.js

const readSavedPin = (slug) => {
  try {
    return JSON.parse(storage.get(userKey(slug)))?.pin || '';
  } catch {
    return '';
  }
};

// Heutiges Datum in lokaler Zeit
const getTodayIso = () => {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
};

// Kanäle, die sich gerade noch schließen (siehe Live-Synchronisierung)
const closingChannels = new Map();

// Kopiert Text in die Zwischenablage. Die moderne API gibt es nur in sicheren
// Kontexten (HTTPS); sonst greift der alte Weg über ein verstecktes Textfeld.
async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // weiter mit dem Fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function TerminfinderApp() {
  const [moodIndex, setMoodIndex] = useState(loadMoodIndex);
  const mood = MOODS[moodIndex];
  const [view, setView] = useState('vote'); // 'create' | 'vote'
  const [space, setSpace] = useState(NO_SPACE);
  // Mit ?space= im Link sofort den Spinner zeigen, nicht kurz das Formular
  const [loadingSpace, setLoadingSpace] = useState(() =>
    new URLSearchParams(window.location.search).has('space')
  );
  const [loadError, setLoadError] = useState('');
  const [notFoundSlug, setNotFoundSlug] = useState(null);
  const [saving, setSaving] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [createError, setCreateError] = useState('');

  // Kalender-Monatsansicht
  const [currentMonth, setCurrentMonth] = useState(() =>
    parseMonthKey(toMonthKey(new Date()))
  );
  // Tag (und Zeitfenster), den der Kalender öffnen und kurz hervorheben soll
  const [highlight, setHighlight] = useState(null);
  const [minHours, setMinHours] = useState(1);
  // Lokales Datum von heute: ältere Tage zählen nicht mehr fürs Ranking
  const [todayIso, setTodayIso] = useState(getTodayIso);
  const [onlyMyAvailable, setOnlyMyAvailable] = useState(false);
  const [shownResults, setShownResults] = useState(RESULTS_STEP);
  // Filter (Mindestdauer, "Nur meine") stecken hinter einem Knopf
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Solange ein Tag offen ist, wird die Ergebnisliste ausgeblendet
  const [dayOpen, setDayOpen] = useState(false);

  // Aktueller Nutzer im Space
  const [currentUser, setCurrentUser] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef(null);

  // "Deine Spaces": in diesem Browser geöffnete Spaces
  const savedSpaces = useSavedSpaces();

  const activeSlugRef = useRef(null); // Space, den der Nutzer gerade sehen will
  const requestIdRef = useRef(0); // nur die neueste Anfrage darf den State setzen
  const loadingRef = useRef(false);
  const writeQueueRef = useRef(Promise.resolve());
  const writeCountRef = useRef(0);
  const syncedVotesRef = useRef({}); // zuletzt vom Server bestätigte Stimmen
  const channelRef = useRef(null);

  // Schreibzugriffe nacheinander ausführen, damit sie sich nicht überholen
  const runWrite = useCallback((task) => {
    writeCountRef.current += 1;
    const result = writeQueueRef.current.then(task);
    writeQueueRef.current = result.catch(() => {});
    return result;
  }, []);

  // Andere offene Geräte bitten, neu zu laden (enthält keine Daten)
  const notifyOthers = useCallback((spaceId) => {
    const live = channelRef.current;
    if (live?.spaceId === spaceId) {
      live.channel.send({ type: 'broadcast', event: 'changed', payload: {} });
    }
  }, []);

  // Space aus Supabase anhand des Slugs laden.
  // silent: Aktualisierung im Hintergrund, ohne Spinner und ohne Fehlerseite
  const fetchSpaceBySlug = useCallback(async (slug, { resetMonth = true, silent = false } = {}) => {
    if (silent) {
      if (slug !== activeSlugRef.current || loadingRef.current) return;
    } else {
      activeSlugRef.current = slug;
    }
    const requestId = ++requestIdRef.current;
    const isOutdated = () => requestId !== requestIdRef.current;

    if (!slug) {
      loadingRef.current = false;
      setLoadingSpace(false);
      setSpace(NO_SPACE);
      setNotFoundSlug(null);
      setLoadError('');
      if (resetMonth) setCurrentMonth(parseMonthKey(toMonthKey(new Date())));
      return;
    }

    if (!silent) {
      loadingRef.current = true;
      setLoadingSpace(true);
      setNotFoundSlug(null);
      setLoadError('');
    }

    try {
      // Erst eigene offene Schreibzugriffe abwarten
      let queue;
      do {
        queue = writeQueueRef.current;
        await queue;
      } while (queue !== writeQueueRef.current);
      const writesAtStart = writeCountRef.current;

      const { data, error } = await supabase.rpc('get_space', { p_slug: slug });
      if (error) throw error;
      if (isOutdated()) return;
      // Inzwischen selbst etwas geändert: der Schreibzugriff lädt danach neu
      if (silent && writesAtStart !== writeCountRef.current) return;

      if (!data) {
        // Alten Space (und damit seinen Live-Kanal) nicht im Hintergrund weiterlaufen lassen
        syncedVotesRef.current = {};
        setSpace(NO_SPACE);
        setNotFoundSlug(slug);
        markSpaceExpired(slug);
        return;
      }

      const nextSpace = toSpace(data);
      // In "Deine Spaces" eintragen (Titel aktuell halten, nur echtes Öffnen zählt als "zuletzt")
      saveSpace(
        { slug: nextSpace.slug, title: nextSpace.title, hasPin: nextSpace.hasPin },
        { touch: !silent }
      );
      syncedVotesRef.current = nextSpace.votes;
      setSpace(nextSpace);
      setNotFoundSlug(null);
      setLoadError('');

      if (resetMonth) setCurrentMonth(parseMonthKey(nextSpace.startMonth));
    } catch (err) {
      console.error('Fehler beim Laden des Spaces:', err);
      if (!silent && !isOutdated()) {
        syncedVotesRef.current = {};
        setSpace(NO_SPACE);
        setLoadError('Space konnte nicht geladen werden. Prüfe deine Internetverbindung.');
      }
    } finally {
      if (!silent && !isOutdated()) {
        loadingRef.current = false;
        setLoadingSpace(false);
      }
    }
  }, []);

  const goToStartPage = () => {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('space');
    window.history.pushState({}, '', nextUrl.toString());
    setView('vote');
    fetchSpaceBySlug(null, { resetMonth: true });
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  // Space aus "Deine Spaces" öffnen
  const openSpace = (slug) => {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('space', slug);
    window.history.pushState({}, '', nextUrl.toString());
    setView('vote');
    fetchSpaceBySlug(slug, { resetMonth: true });
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  // Link zur Startseite (für Strg/Cmd-Klick und als echtes Link-Ziel)
  const startPageHref = (() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('space');
    return url.pathname + url.search;
  })();

  // Beim ersten Laden & bei Browser Zurück/Vorwärts URL prüfen
  useEffect(() => {
    const loadFromUrl = () => {
      const slug = new URLSearchParams(window.location.search).get('space');
      // Zurück/Vorwärts verlässt auch das "Neuer Space"-Formular
      setView('vote');
      fetchSpaceBySlug(slug, { resetMonth: true });
    };

    loadFromUrl();
    window.addEventListener('popstate', loadFromUrl);
    return () => window.removeEventListener('popstate', loadFromUrl);
  }, [fetchSpaceBySlug]);

  // Live-Synchronisierung via Supabase Realtime (Broadcast)
  useEffect(() => {
    if (!space.id) return;

    const spaceId = space.id;
    const topic = `space-live-${spaceId}`;
    const refresh = () => fetchSpaceBySlug(space.slug, { resetMonth: false, silent: true });
    let cancelled = false;
    let channel = null;

    const connect = async () => {
      // supabase.channel() gibt einen gleichnamigen Kanal zurück, der sich noch schließt
      // (z. B. schnell A -> B -> A). Den erst fertig schließen lassen, sonst bleibt Live-Sync tot.
      const closing = closingChannels.get(topic);
      if (closing) await closing;
      if (cancelled) return;

      // Beim ersten Verbinden sind die Daten gerade erst geladen. Nur nach einem
      // Fehler, Abbruch oder Warten muss neu geladen werden, was verpasst worden sein kann.
      let isUpToDate = !closing;
      channel = supabase
        .channel(topic)
        .on('broadcast', { event: 'changed' }, refresh)
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && !isUpToDate) refresh();
          isUpToDate = false;
        });
      channelRef.current = { spaceId, channel };
    };
    connect();

    return () => {
      cancelled = true;
      if (!channel) return;
      if (channelRef.current?.channel === channel) channelRef.current = null;
      const removal = supabase
        .removeChannel(channel)
        .catch(() => {})
        .finally(() => {
          if (closingChannels.get(topic) === removal) closingChannels.delete(topic);
        });
      closingChannels.set(topic, removal);
    };
  }, [space.id, space.slug, fetchSpaceBySlug]);

  // Filter- & Fehler-States beim Space-Wechsel zurücksetzen
  useEffect(() => {
    setHighlight(null);
    setMinHours(1);
    setOnlyMyAvailable(false);
    setVoteError('');
    setShownResults(RESULTS_STEP);
    setFiltersOpen(false);
  }, [space.slug]);

  // Gespeicherten Nutzer gegen aktuelle Teilnehmerliste validieren
  useEffect(() => {
    if (loadingSpace) return;

    try {
      const saved = storage.get(userKey(space.slug));
      if (!saved) {
        setCurrentUser(null);
        return;
      }
      const parsedUser = JSON.parse(saved);
      if (!parsedUser?.id || !parsedUser?.name) {
        storage.remove(userKey(space.slug));
        setCurrentUser(null);
        return;
      }

      // PIN-Space ohne gespeicherte PIN (alte Anmeldung): einmal neu anmelden
      if (space.hasPin && !parsedUser.pin) {
        setCurrentUser(null);
        return;
      }

      const matchedParticipant =
        space.participants.find((p) => p.id === parsedUser.id) ||
        space.participants.find(
          (p) => p.name.toLowerCase() === parsedUser.name.toLowerCase()
        );

      if (matchedParticipant) {
        setCurrentUser(matchedParticipant);
        if (matchedParticipant.id !== parsedUser.id) {
          storage.set(
            userKey(space.slug),
            JSON.stringify({ ...matchedParticipant, pin: parsedUser.pin })
          );
        }
      } else {
        storage.remove(userKey(space.slug));
        setCurrentUser(null);
      }
    } catch {
      storage.remove(userKey(space.slug));
      setCurrentUser(null);
    }
  }, [space.slug, space.participants, space.hasPin, loadingSpace]);

  // Mood-Farben als CSS-Variablen auf <html> setzen (auch für den Bereich hinter der Seite).
  // Layout-Effect, damit schon der erste Frame die richtigen Farben hat.
  useLayoutEffect(() => {
    const root = document.documentElement;
    Object.entries(mood.vars).forEach(([name, value]) => root.style.setProperty(name, value));
  }, [mood]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  // "Heute" um Mitternacht weiterschalten, auch wenn der Tab offen bleibt.
  // Nach dem Aufwachen (Tab im Hintergrund, Gerät im Ruhezustand) direkt prüfen.
  useEffect(() => {
    let timer;
    const update = () => {
      setTodayIso(getTodayIso());
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      clearTimeout(timer);
      timer = setTimeout(update, nextMidnight - now + 1000);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') update();
    };
    update();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Tag im Kalender öffnen (optional mit Zeitfenster, das kurz aufleuchtet)
  const openDayInCalendar = useCallback((iso, start = null, end = null) => {
    const parsed = parseIsoDate(iso);
    setCurrentMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    setHighlight({ iso, start, end, id: Date.now() });
  }, []);

  // Neuen Space in Supabase speichern & URL aktualisieren
  const handleCreateSpace = async ({ title, description, pin, startMonth }) => {
    setCreateError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setCreateError('Bitte gib einen Space-Namen ein.');
      return;
    }

    setSaving(true);
    const slug = generateSlug(cleanTitle);
    const resolvedStartMonth = startMonth || toMonthKey(new Date());

    try {
      const { data: created, error } = await supabase.rpc('create_space', {
        p_slug: slug,
        p_title: cleanTitle,
        p_description: description.trim(),
        p_pin: pin.trim(),
        p_start_month: resolvedStartMonth,
      });

      if (error) throw error;

      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('space', created.slug);
      window.history.pushState({}, '', nextUrl.toString());

      // laufende Ladevorgänge verwerfen
      requestIdRef.current += 1;
      activeSlugRef.current = created.slug;
      loadingRef.current = false;
      setLoadingSpace(false);
      syncedVotesRef.current = {};
      setSpace(toSpace(created));
      saveSpace({ slug: created.slug, title: created.title, hasPin: created.has_pin });

      setCurrentMonth(parseMonthKey(created.start_month));
      setCurrentUser(null);
      setNotFoundSlug(null);
      setLoadError('');
      setNameInput('');
      setPinInput('');
      setAuthError('');
      setView('vote');
      // Das Formular ist lang: am Handy wurde weit unten gescrollt, der neue Space
      // soll aber oben beginnen, damit das Namensfeld sofort sichtbar ist
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    } catch (err) {
      console.error(err);
      setCreateError(
        SERVER_ERRORS[limitCode(err)] ||
          'Space konnte nicht gespeichert werden. Prüfe deine Supabase-Verbindung.'
      );
    } finally {
      setSaving(false);
    }
  };

  // Teilnehmer-Beitritt (in Supabase speichern oder bestehenden Namen abrufen)
  const handleJoin = async (e) => {
    e.preventDefault();
    setAuthError('');

    const pin = pinInput.trim();
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setAuthError('Bitte gib deinen Vornamen ein.');
      return;
    }

    const { id: spaceId, slug } = space;
    setSaving(true);
    try {
      const { data, error } = await runWrite(() =>
        supabase.rpc('join_space', { p_slug: slug, p_pin: pin, p_name: cleanName })
      );
      if (error) throw error;
      if (!data.error) notifyOthers(spaceId);
      if (activeSlugRef.current !== slug) return; // inzwischen woanders

      if (data.error) {
        setAuthError(SERVER_ERRORS[data.error] || 'Beitritt fehlgeschlagen. Bitte erneut versuchen.');
        return;
      }

      const { participant } = data;
      storage.set(userKey(slug), JSON.stringify({ ...participant, pin }));
      setSpace((prev) => {
        if (prev.participants.some((p) => p.id === participant.id)) return prev;
        return { ...prev, participants: [...prev.participants, participant] };
      });
      setCurrentUser(participant);
      setNameInput('');
      setPinInput('');
      fetchSpaceBySlug(slug, { resetMonth: false, silent: true });
    } catch (err) {
      console.error(err);
      setAuthError(SERVER_ERRORS[limitCode(err)] || 'Beitritt fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setSaving(false);
    }
  };

  // Status auf ausgewählte Tage und Stunden anwenden (Optimistic UI + Supabase)
  const handleApplyVote = async (datesToUpdate, hoursToUpdate, status) => {
    if (!currentUser || datesToUpdate.length === 0 || hoursToUpdate.length === 0) return;
    setVoteError('');

    const { id: spaceId, slug } = space;
    const participantId = currentUser.id;
    const keys = datesToUpdate.flatMap((dateIso) =>
      hoursToUpdate.map((hour) => voteKey(dateIso, hour, participantId))
    );

    setSpace((prev) => {
      const nextVotes = { ...prev.votes };
      keys.forEach((key) => {
        if (status === null) {
          delete nextVotes[key];
        } else {
          nextVotes[key] = status;
        }
      });
      return { ...prev, votes: nextVotes };
    });

    const withVotes = (votes, source) => {
      const next = { ...votes };
      keys.forEach((key) => {
        if (source[key]) next[key] = source[key];
        else delete next[key];
      });
      return next;
    };

    let failure = '';
    try {
      const { data, error } = await runWrite(() =>
        supabase.rpc('set_votes', {
          p_slug: slug,
          p_pin: readSavedPin(slug),
          p_participant_id: participantId,
          p_dates: datesToUpdate,
          p_hours: hoursToUpdate,
          p_status: status,
        })
      );
      if (error) throw error;
      failure = data.error || '';
    } catch (err) {
      console.error('Fehler beim Speichern der Stimmen:', err);
      failure = limitCode(err) || 'network';
    }

    if (!failure) notifyOthers(spaceId);
    if (activeSlugRef.current !== slug) return;

    if (!failure) {
      syncedVotesRef.current = withVotes(
        syncedVotesRef.current,
        Object.fromEntries(keys.map((key) => [key, status]))
      );
    } else {
      // Nicht gespeicherte Änderung zurücknehmen (geht auch offline)
      setSpace((prev) => ({ ...prev, votes: withVotes(prev.votes, syncedVotesRef.current) }));

      if (failure === 'bad_pin' || failure === 'unknown_participant') {
        storage.remove(userKey(slug));
        setCurrentUser(null);
        setAuthError(SERVER_ERRORS[failure]);
      }
      setVoteError(SERVER_ERRORS[failure] || 'Änderung konnte nicht gespeichert werden.');
    }

    fetchSpaceBySlug(slug, { resetMonth: false, silent: true });
  };

  // Link teilen
  const handleShare = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('space', space.slug);
    const shareUrl = url.toString();

    if (navigator.share) {
      try {
        await navigator.share({
          title: space.title,
          text: `Wann hast du Zeit für "${space.title}"? Trage deine Zeiten im Kalender ein:`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (await copyToClipboard(shareUrl)) {
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } else {
      window.prompt('Link zum Teilen kopieren:', shareUrl);
    }
  };


  // Stimmen gruppiert: { datum: { personId: { stunde: status } } }
  const votesByDate = useMemo(() => indexVotes(space.votes), [space.votes]);

  // Live-Ranking: bestes Zeitfenster pro kommendem Tag
  const { results, activeCount: activeVotersCount } = useMemo(
    () => computeRanking(votesByDate, space.participants, todayIso, { minHours }),
    [votesByDate, space.participants, todayIso, minHours]
  );
  const silentCount = Math.max(0, space.participants.length - activeVotersCount);

  // "Nur meine": nur Zeitfenster, in denen ich selbst die ganze Zeit kann
  const myResults = useMemo(() => {
    if (!currentUser || !onlyMyAvailable) return null;
    return computeRanking(votesByDate, space.participants, todayIso, {
      minHours,
      requiredId: currentUser.id,
    }).results;
  }, [currentUser, onlyMyAvailable, votesByDate, space.participants, todayIso, minHours]);

  const visibleResults = myResults || results;
  const visiblePerfectMatches = visibleResults.filter((r) => r.isPerfect);
  const visibleAlternatives = visibleResults.filter((r) => !r.isPerfect);
  // Gemeinsames Limit: erst die "Alle können"-Termine, dann die weiteren
  const shownPerfectMatches = visiblePerfectMatches.slice(0, shownResults);
  const shownAlternatives = visibleAlternatives.slice(
    0,
    Math.max(0, shownResults - visiblePerfectMatches.length)
  );
  const hiddenResultCount = visibleResults.length - shownPerfectMatches.length - shownAlternatives.length;

  // Abmelden, um unter einem anderen Namen weiterzumachen
  const handleSwitchUser = () => {
    storage.remove(userKey(space.slug));
    setCurrentUser(null);
    setOnlyMyAvailable(false);
  };

  const filterActive = minHours > 1 || onlyMyAvailable;

  const surfaceClass = 'bg-surface/75 backdrop-blur-md border border-amber-200/15';

  // Teilnehmer-Kürzel: höchstens 4 Plätze, bei mehr Personen das letzte als "+N"
  const avatarSlots = space.participants.length > MAX_AVATARS ? MAX_AVATARS - 1 : MAX_AVATARS;
  // Das eigene Kürzel steht immer vorne, damit es nie im "+N" verschwindet
  const orderedParticipants = currentUser
    ? [
        ...space.participants.filter((p) => p.id === currentUser.id),
        ...space.participants.filter((p) => p.id !== currentUser.id),
      ]
    : space.participants;
  const visibleAvatars = orderedParticipants.slice(0, avatarSlots);
  const hiddenAvatars = orderedParticipants.slice(avatarSlots);

  // Ohne geöffneten Space ist das Formular die Startseite
  const isStartPage = !space.id && !loadError && !notFoundSlug;
  // Überall außer auf der Startseite selbst führt das Logo dorthin zurück
  const showHomeLink = !isStartPage;
  const notFoundIsSaved = !!notFoundSlug && savedSpaces.some((s) => s.slug === notFoundSlug);

  // Der Favorit ist das beste kommende Zeitfenster, unabhängig vom Filter "Nur meine"
  // Bei Gleichstand (gleich viele Leute, gleich lang, gleich viele "Bevorzugt") gibt es mehrere
  // Favoriten: alle bekommen den Pokal, statt dass nur das frühere Datum gewinnt
  // Pokal nur, wenn am besten Termin mindestens zwei Personen können. Sonst wäre bei nur
  // einer Zusage jeder Tag mit dieser einen Stimme ein (gleichwertiger) "Favorit".
  const favorites =
    results.length > 0 && results[0].availableCount >= 2
      ? results.filter((r) => isSameRank(r, results[0]))
      : [];
  const favoriteKeys = new Set(favorites.map((r) => r.key));
  const favoriteIsos = favorites.map((r) => r.iso);
  const isFavoriteTie = favorites.length > 1;
  const hasAnyVotes = Object.keys(votesByDate).some((iso) => iso >= todayIso);

  const hasAnyResults = results.length > 0;
  const hasVisibleResults = visibleResults.length > 0;

  return (
    <div className="dark">
      <TwilightBackground mood={mood} />

      <div className="min-h-screen font-mono-lofi text-ink sm:py-6 pb-24">
        {/* Äußerer Rahmen mit sm:px-4 wie <main>: Header ist auf dem Desktop genau so breit wie die Karten */}
        <div className="sticky top-0 sm:top-4 z-20 max-w-lg mx-auto sm:px-4">
        <header className="bg-chrome/85 backdrop-blur-md border-b sm:border border-amber-200/15 sm:rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
          <div className="px-4 h-14 flex items-center justify-between gap-2">
            {showHomeLink ? (
              // Im Space: Logo führt zur Startseite mit "Deine Spaces"
              <a
                href={startPageHref}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  setCreateError('');
                  goToStartPage();
                }}
                aria-label="Zur Startseite mit deinen Spaces"
                title="Deine Spaces"
                className="group -ml-2 h-11 pl-1 pr-2 flex items-center gap-1.5 rounded-lg hover:bg-well/60 transition"
              >
                <ChevronLeft className="w-4 h-4 text-muted group-hover:text-amber-300 shrink-0" aria-hidden="true" />
                <Calendar className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="font-pixel text-base sm:text-lg tracking-tight text-ink pl-1">
                  TimeSync
                </span>
              </a>
            ) : (
              <div className="flex items-center gap-2.5">
                <Calendar className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="font-pixel text-base sm:text-lg tracking-tight text-ink">
                  TimeSync
                </span>
              </div>
            )}

            <div className="flex items-center gap-2">
              {/* Nur im Formular: zurück zum offenen Space ("+ Neuen Space" steht im Footer) */}
              {view === 'create' && space.id && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setView('vote');
                  }}
                  className="h-[34px] inline-flex items-center type-label px-3 rounded-lg bg-well/70 text-ink border border-amber-200/15 hover:border-amber-400/40 hover:text-amber-300 transition active:translate-y-[1px]"
                >
                  Zurück zum Space
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = (moodIndex + 1) % MOODS.length;
                  setMoodIndex(next);
                  saveMood(MOODS[next].id);
                }}
                aria-label={`Mood wechseln (aktuell: ${mood.name})`}
                title={`Mood: ${mood.name}`}
                className="p-2 rounded-lg bg-well/70 border border-amber-200/15 text-amber-300/90 hover:border-amber-400/40 hover:text-amber-300 transition active:translate-y-[1px]"
              >
                {(() => {
                  const MoodIcon = MOOD_ICONS[mood.id] || CloudRain;
                  return <MoodIcon className="w-4 h-4" aria-hidden="true" />;
                })()}
              </button>
            </div>
          </div>
        </header>
        </div>

        <main className="max-w-lg mx-auto px-4 pt-5 sm:pt-6 space-y-5">
          {loadingSpace ? (
            <div className={`${surfaceClass} p-10 rounded-lg flex flex-col items-center justify-center gap-3 text-center`}>
              <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              <p className="type-heading text-muted">Lade Space...</p>
            </div>
          ) : view === 'create' || isStartPage ? (
            <>
              {isStartPage && (
                <SavedSpacesList
                  spaces={savedSpaces}
                  surfaceClass={surfaceClass}
                  onOpenSpace={openSpace}
                />
              )}
              <CreateSpaceForm
                surfaceClass={surfaceClass}
                saving={saving}
                createError={createError}
                onCreateSpace={handleCreateSpace}
              />
            </>
          ) : loadError ? (
            <div className={`${surfaceClass} p-6 rounded-lg text-center space-y-4`}>
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div>
                <h1 className="font-pixel text-base text-ink">Verbindungsfehler</h1>
                <p className="text-xs text-muted mt-1">{loadError}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const slug = new URLSearchParams(window.location.search).get('space');
                    fetchSpaceBySlug(slug, { resetMonth: true });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 text-on-accent type-heading"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Erneut versuchen
                </button>
                <button
                  type="button"
                  onClick={goToStartPage}
                  className="px-4 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-ink type-heading"
                >
                  Zur Startseite
                </button>
              </div>
            </div>
          ) : notFoundSlug ? (
            <div className={`${surfaceClass} p-6 rounded-lg text-center space-y-4`}>
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div>
                <h1 className="font-pixel text-base text-ink">Space nicht gefunden</h1>
                <p className="text-xs text-muted mt-1">
                  Der Link <span className="text-amber-300">?space={notFoundSlug}</span> existiert nicht oder wurde gelöscht.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={goToStartPage}
                  className="px-4 py-2.5 rounded-lg bg-amber-500 text-on-accent type-heading"
                >
                  {savedSpaces.some((s) => !s.expired) ? 'Zu deinen Spaces' : '+ Neuen Space erstellen'}
                </button>
                {notFoundIsSaved && (
                  <button
                    type="button"
                    onClick={() => {
                      removeSavedSpace(notFoundSlug);
                      goToStartPage();
                    }}
                    className="px-4 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-ink type-heading"
                  >
                    Aus Liste entfernen
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <section className={`${surfaceClass} p-4 rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}>
                {/* Ohne Beschreibung: Titel und Knopf auf einer Mittellinie */}
                <div className={`flex justify-between gap-3 ${space.description ? 'items-start' : 'items-center'}`}>
                  <div className="min-w-0">
                    <h1 className="font-pixel text-lg sm:text-xl leading-snug text-ink break-words">
                      {space.title}
                    </h1>
                    {space.description && (
                      <p className="text-xs sm:text-sm text-muted mt-1 leading-relaxed break-words">
                        {space.description}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleShare}
                    // Nebenaktion: umrandet statt gefüllt, damit "Mitmachen" der einzige Hauptknopf ist
                    className="shrink-0 h-9 flex items-center gap-1.5 px-3 rounded-lg bg-well/70 text-amber-300 type-label border border-amber-400/40 hover:border-amber-400/70 hover:bg-well-hover active:translate-y-[1px] transition"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                    {copied ? 'Kopiert!' : 'Einladen'}
                  </button>
                </div>

                {/* Teilnehmer-Kürzel und "du: Name · wechseln" in einer Zeile */}
                {space.participants.length > 0 && (
                <div className="mt-4 pt-3.5 border-t border-amber-200/10 flex items-center justify-between gap-2">
                  <div
                    className="flex gap-[3px] shrink-0"
                    role="group"
                    aria-label={`${space.participants.length} Teilnehmer${
                      silentCount > 0 && activeVotersCount > 0 ? `, ${activeVotersCount} aktiv` : ''
                    }`}
                  >
                    {visibleAvatars.map((p) => (
                      <span
                        key={p.id}
                        title={p.name}
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-[10px] font-bold ring-1 ring-surface ${
                          currentUser?.id === p.id
                            ? 'bg-me text-indigo-100 border border-indigo-300/60'
                            : 'bg-chip text-ink border border-amber-200/20'
                        }`}
                      >
                        {Array.from(p.name).slice(0, 2).join('').toUpperCase()}
                      </span>
                    ))}
                    {hiddenAvatars.length > 0 && (
                      <span
                        title={hiddenAvatars.map((p) => p.name).join(', ')}
                        className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[10px] font-bold ring-1 ring-surface bg-well text-muted border border-amber-200/20"
                      >
                        +{hiddenAvatars.length}
                      </span>
                    )}
                  </div>
                  {currentUser && (
                    // Nur der Name wird bei Platzmangel gekürzt, "wechseln" bleibt immer sichtbar
                    <span className="min-w-0 flex items-center gap-1 text-xs text-muted">
                      <span className="min-w-0 truncate">
                        du: <span className="text-indigo-200">{currentUser.name}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={handleSwitchUser}
                        className="shrink-0 hover:text-amber-300 underline decoration-amber-400/40 underline-offset-4 transition"
                      >
                        wechseln
                      </button>
                    </span>
                  )}
                </div>
                )}
              </section>

              {/* SCHNELL-LOGIN */}
              {!currentUser && (
                <form
                  onSubmit={handleJoin}
                  className={`${surfaceClass} border-amber-400/30 p-4 rounded-lg space-y-3 shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}
                >
                  <label htmlFor="join-name" className="block type-heading text-ink">
                    Wie heißt du?
                  </label>

                  {space.hasPin && (
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      aria-label="Space-PIN"
                      placeholder="Space-PIN"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-lg bg-well/80 border border-amber-200/15 text-base text-ink placeholder:text-muted/80 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
                    />
                  )}

                  {/* Name und Knopf in einer Zeile; auf sehr schmalen Handys untereinander */}
                  <div className="flex flex-col min-[360px]:flex-row gap-2">
                    <input
                      id="join-name"
                      type="text"
                      required
                      placeholder="Dein Vorname"
                      maxLength={40}
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      // text-base = 16px: verhindert, dass iOS beim Antippen hineinzoomt
                      className="w-full min-[360px]:flex-1 min-w-0 h-11 shrink-0 px-3.5 rounded-lg bg-well/80 border border-amber-200/15 text-base text-ink placeholder:text-muted/80 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
                    />
                    <button
                      type="submit"
                      disabled={saving}
                      className="shrink-0 h-11 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-on-accent type-heading border border-amber-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition active:translate-y-[1px]"
                    >
                      {saving ? '...' : 'Mitmachen'}
                    </button>
                  </div>

                  {authError && (
                    <p className="text-xs text-rose-300 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400" /> {authError}
                    </p>
                  )}
                </form>
              )}

              {/* INTERAKTIVER KALENDER */}
              <CalendarGrid
                key={space.slug}
                surfaceClass={surfaceClass}
                currentMonth={currentMonth}
                onChangeMonth={setCurrentMonth}
                currentUser={currentUser}
                votesByDate={votesByDate}
                participants={space.participants}
                activeCount={activeVotersCount}
                highlight={highlight}
                onApplyVote={handleApplyVote}
                favoriteIsos={favoriteIsos}
                todayIso={todayIso}
                onDayOpenChange={setDayOpen}
                voteError={voteError}
              />

              {/* LIVE-ERGEBNISLISTE (ausgeblendet, solange ein Tag offen ist) */}
              {!dayOpen && (
              <section className="space-y-4 pt-2">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2
                    className={`type-heading ${
                      visiblePerfectMatches.length > 0 ? 'text-emerald-300' : 'text-section'
                    }`}
                  >
                    {visiblePerfectMatches.length > 0 ? 'Alle können' : 'Beste Zeitfenster'}
                  </h2>
                  {hasAnyVotes && (
                    <button
                      type="button"
                      onClick={() => setFiltersOpen((prev) => !prev)}
                      aria-expanded={filtersOpen}
                      aria-controls="result-filters"
                      className={`relative inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-xs transition ${
                        filtersOpen || filterActive
                          ? 'bg-amber-500/15 text-amber-200 border-amber-400/50'
                          : 'bg-well/75 text-muted border-amber-200/15 hover:text-amber-300 hover:border-amber-400/40'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      Filter
                      {filterActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-label="(aktiv)" />
                      )}
                    </button>
                  )}
                </div>

                {hasAnyVotes && filtersOpen && (
                  <div
                    id="result-filters"
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-amber-200/15 bg-surface/60"
                  >
                    {/* Mindestdauer als eine zusammenhängende Leiste, "Std." nur einmal */}
                    <div className="inline-flex items-center gap-2 type-label text-muted">
                      <span id="min-hours-label">Mind.</span>
                      <div
                        role="group"
                        aria-labelledby="min-hours-label"
                        className="inline-flex rounded-md border border-amber-200/15 bg-well/75 overflow-hidden divide-x divide-amber-200/10"
                      >
                        {MIN_HOURS_OPTIONS.map((h) => (
                          <button
                            key={h}
                            type="button"
                            aria-pressed={minHours === h}
                            aria-label={`Mindestens ${h} ${h === 1 ? 'Stunde' : 'Stunden'}`}
                            onClick={() => setMinHours(h)}
                            className={`w-11 h-11 type-label transition ${
                              minHours === h
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'text-muted hover:text-amber-300 hover:bg-well-hover/60'
                            }`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                      <span aria-hidden="true">Std.</span>
                    </div>
                    {currentUser && (
                      <button
                        type="button"
                        onClick={() => setOnlyMyAvailable((prev) => !prev)}
                        aria-pressed={onlyMyAvailable}
                        className={`inline-flex items-center gap-1.5 h-11 type-label px-2.5 rounded-md border transition ${
                          onlyMyAvailable
                            ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                            : 'bg-well/75 text-muted border-amber-200/15 hover:text-amber-300 hover:border-amber-400/40'
                        }`}
                      >
                        <Filter className="w-3 h-3" aria-hidden="true" />
                        <span>Nur meine</span>
                      </button>
                    )}
                  </div>
                )}

                {!hasAnyResults ? (
                  <div className="text-center py-8 px-4 rounded-lg border border-dashed border-amber-200/20 bg-surface/50 text-xs sm:text-sm text-muted">
                    {hasAnyVotes && minHours > 1
                      ? `Noch kein Zeitfenster von mindestens ${minHours} Stunden, in dem jemand kann.`
                      : 'Noch keine kommenden Zeiten eingetragen. Tippe oben im Kalender auf einen Tag und trage ein, wann du kannst!'}
                  </div>
                ) : !hasVisibleResults ? (
                  <div className="text-center py-6 px-4 rounded-lg border border-dashed border-amber-200/20 bg-surface/50 text-xs text-muted space-y-2">
                    <p>Keine Zeitfenster, in denen du die ganze Zeit kannst.</p>
                    <button
                      type="button"
                      onClick={() => setOnlyMyAvailable(false)}
                      className="type-label text-amber-300 underline underline-offset-4"
                    >
                      Alle Zeitfenster anzeigen
                    </button>
                  </div>
                ) : (
                  <>
                    {shownPerfectMatches.length > 0 && (
                      <div className="space-y-2.5">
                        {shownPerfectMatches.map((item) => (
                          <ResultCard
                            key={item.key}
                            item={item}
                            isTop={favoriteKeys.has(item.key)}
                            isTie={isFavoriteTie}
                            isPerfect
                            onJumpToDate={() => openDayInCalendar(item.iso, item.start, item.end)}
                          />
                        ))}
                      </div>
                    )}

                    {shownAlternatives.length > 0 && (
                      <div className="space-y-2.5">
                        {/* Ohne "Alle können"-Gruppe steht "Beste Zeitfenster" schon oben */}
                        {visiblePerfectMatches.length > 0 && (
                          <h2 className="px-1 pt-2 type-heading text-section">Weitere Zeitfenster</h2>
                        )}

                        {shownAlternatives.map((item) => (
                          <ResultCard
                            key={item.key}
                            item={item}
                            isTop={favoriteKeys.has(item.key)}
                            isTie={isFavoriteTie}
                            isPerfect={false}
                            onJumpToDate={() => openDayInCalendar(item.iso, item.start, item.end)}
                          />
                        ))}
                      </div>
                    )}

                    {hiddenResultCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShownResults((n) => n + RESULTS_STEP)}
                        className="w-full py-2.5 rounded-lg border border-amber-200/15 text-xs text-muted hover:text-amber-300 hover:border-amber-400/40 transition"
                      >
                        Mehr anzeigen ({hiddenResultCount} weitere)
                      </button>
                    )}
                  </>
                )}
              </section>
              )}
            </>
          )}

          <footer className="pt-3 pb-2 flex flex-col items-center gap-y-6 text-[11px] text-muted">
            {/* "Neuer Space" war früher oben im Kopf */}
            {/* Im Formular steht "Zurück zum Space" schon oben im Kopf */}
            {space.id && !loadingSpace && view !== 'create' && (
              <button
                type="button"
                onClick={() => {
                  setCreateError('');
                  setAuthError('');
                  // Sonst öffnet der Kalender beim Zurückkommen den zuletzt angesprungenen Tag erneut
                  setHighlight(null);
                  setView('create');
                  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
                }}
                className="hover:text-amber-300 underline underline-offset-4"
              >
                + Neuen Space erstellen
              </button>
            )}
            <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
              <a
                href={`${import.meta.env.BASE_URL}datenschutz.html`}
                target="_blank"
                rel="noopener"
                className="hover:text-amber-300 underline underline-offset-4"
              >
                Datenschutz
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={`${import.meta.env.BASE_URL}impressum.html`}
                target="_blank"
                rel="noopener"
                className="hover:text-amber-300 underline underline-offset-4"
              >
                Impressum
              </a>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
