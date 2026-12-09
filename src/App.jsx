/*
 * Main component: holds the app's central state and connects all other parts.
 * - Loads the group named in the URL (?space=...); without one, shows the create form
 * - Creates groups, handles joining and saves votes (Supabase functions)
 * - Reloads in the background when someone else makes a change (Realtime Broadcast)
 * - Remembers who you are in each group (localStorage, including the group PIN)
 * - Calculates the ranking of the best upcoming days
 * - Renders the header, group info, join form, results and error screens
 */
import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  Calendar, Users, Share2, Check, Sparkles, AlertCircle,
  CloudRain, Sunset, Waves, Trophy, Loader2, RefreshCw, Filter
} from 'lucide-react';
import { supabase } from './supabaseClient';
import {
  generateSlug,
  parseIsoDate,
  toIsoDate,
  toMonthKey,
  parseMonthKey,
  formatDateFull,
} from './utils/dateHelpers';
import { MOODS, loadMoodIndex, saveMood } from './constants/moods';
import TwilightBackground from './components/TwilightBackground';
import CreateSpaceForm from './components/CreateSpaceForm';
import CalendarGrid from './components/CalendarGrid';
import MyDaysSummary from './components/MyDaysSummary';
import ResultCard from './components/ResultCard';

// So viele Ergebnis-Karten pro Liste auf einmal
const RESULTS_STEP = 10;

// So viele Teilnehmer-Kürzel im Space-Kopf, der Rest wird als "+N" zusammengefasst
const MAX_AVATARS = 4;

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
  ts_vote_limit: 'Du hast die maximale Anzahl an Tagen erreicht.',
  ts_date_too_far: 'Dieser Tag liegt zu weit in der Zukunft.',
};

// Datenbankfehler wie "ts_group_full" wiedererkennen
const limitCode = (err) =>
  Object.keys(SERVER_ERRORS).find((code) => code.startsWith('ts_') && err?.message?.includes(code));

// Antwort von get_space / create_space in den UI-State übersetzen
const toSpace = (data) => {
  const votes = {};
  data.votes.forEach((v) => {
    votes[`${v.date_iso}_${v.participant_id}`] = v.status;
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

const readSavedPin = (slug) => {
  try {
    return JSON.parse(localStorage.getItem(`tf_user_${slug}`))?.pin || '';
  } catch {
    return '';
  }
};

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

  // Kalender-Monatsansicht & Tag-Inspektion (für Gäste)
  const [currentMonth, setCurrentMonth] = useState(() =>
    parseMonthKey(toMonthKey(new Date()))
  );
  const [inspectedDate, setInspectedDate] = useState(null);
  const [highlight, setHighlight] = useState(null); // Tag, den die Ansicht zeigen und kurz hervorheben soll
  const [onlyMyAvailable, setOnlyMyAvailable] = useState(false);
  const [shownPerfect, setShownPerfect] = useState(RESULTS_STEP);
  const [shownOthers, setShownOthers] = useState(RESULTS_STEP);

  // Aktueller Nutzer im Space
  const [currentUser, setCurrentUser] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef(null);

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
        setNotFoundSlug(slug);
        return;
      }

      const nextSpace = toSpace(data);
      syncedVotesRef.current = nextSpace.votes;
      setSpace(nextSpace);
      setNotFoundSlug(null);
      setLoadError('');

      if (resetMonth) setCurrentMonth(parseMonthKey(nextSpace.startMonth));
    } catch (err) {
      console.error('Fehler beim Laden des Spaces:', err);
      if (!silent && !isOutdated()) {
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
  };

  // Beim ersten Laden & bei Browser Zurück/Vorwärts URL prüfen
  useEffect(() => {
    const loadFromUrl = () => {
      const slug = new URLSearchParams(window.location.search).get('space');
      fetchSpaceBySlug(slug, { resetMonth: true });
    };

    loadFromUrl();
    window.addEventListener('popstate', loadFromUrl);
    return () => window.removeEventListener('popstate', loadFromUrl);
  }, [fetchSpaceBySlug]);

  // Live-Synchronisierung via Supabase Realtime (Broadcast)
  useEffect(() => {
    if (!space.id) return;

    const refresh = () => fetchSpaceBySlug(space.slug, { resetMonth: false, silent: true });
    // Beim ersten Verbinden sind die Daten gerade erst geladen. Nur nach einem
    // Fehler oder Abbruch muss neu geladen werden, was verpasst worden sein kann.
    let isUpToDate = true;
    const channel = supabase
      .channel(`space-live-${space.id}`)
      .on('broadcast', { event: 'changed' }, refresh)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isUpToDate) refresh();
        isUpToDate = false;
      });
    channelRef.current = { spaceId: space.id, channel };

    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [space.id, space.slug, fetchSpaceBySlug]);

  // Inspektions-, Filter- & Fehler-States beim Space-Wechsel zurücksetzen
  useEffect(() => {
    setInspectedDate(null);
    setHighlight(null);
    setOnlyMyAvailable(false);
    setVoteError('');
    setShownPerfect(RESULTS_STEP);
    setShownOthers(RESULTS_STEP);
  }, [space.slug]);

  // Gespeicherten Nutzer gegen aktuelle Teilnehmerliste validieren
  useEffect(() => {
    if (loadingSpace) return;

    try {
      const saved = localStorage.getItem(`tf_user_${space.slug}`);
      if (!saved) {
        setCurrentUser(null);
        return;
      }
      const parsedUser = JSON.parse(saved);
      if (!parsedUser?.id || !parsedUser?.name) {
        localStorage.removeItem(`tf_user_${space.slug}`);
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
          localStorage.setItem(
            `tf_user_${space.slug}`,
            JSON.stringify({ ...matchedParticipant, pin: parsedUser.pin })
          );
        }
      } else {
        localStorage.removeItem(`tf_user_${space.slug}`);
        setCurrentUser(null);
      }
    } catch {
      localStorage.removeItem(`tf_user_${space.slug}`);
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

  const jumpToDateMonth = useCallback((iso) => {
    const parsed = parseIsoDate(iso);
    setCurrentMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    setHighlight({ iso, id: Date.now() });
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
      localStorage.setItem(`tf_user_${slug}`, JSON.stringify({ ...participant, pin }));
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

  // Status auf ausgewählte Tage anwenden (Optimistic UI + Supabase)
  const handleApplyBatchVote = async (datesToUpdate, status) => {
    if (!currentUser || datesToUpdate.length === 0) return;
    setVoteError('');

    setSpace((prev) => {
      const nextVotes = { ...prev.votes };
      datesToUpdate.forEach((dateIso) => {
        const key = `${dateIso}_${currentUser.id}`;
        if (status === null) {
          delete nextVotes[key];
        } else {
          nextVotes[key] = status;
        }
      });
      return { ...prev, votes: nextVotes };
    });

    const { id: spaceId, slug } = space;
    const participantId = currentUser.id;
    const keys = datesToUpdate.map((dateIso) => `${dateIso}_${participantId}`);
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
        localStorage.removeItem(`tf_user_${slug}`);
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
          text: `Wann hast du Zeit für "${space.title}"? Trage deine Tage im Kalender ein:`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Link zum Teilen kopieren:', shareUrl);
    }
  };

  // Lokales Datum von heute: ältere Tage zählen nicht mehr fürs Ranking
  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  // Gruppenstatistik & Live-Ranking (basiert auf aktiven Abstimmenden)
  const {
    dayStatsMap,
    perfectMatches,
    bestAlternatives,
    activeVotersCount,
    silentCount,
  } = useMemo(() => {
    const totalParticipants = space.participants.length;
    const participantIdSet = new Set(space.participants.map((p) => p.id));
    const activeDatesSet = new Set();
    const activeVoterIds = new Set();

    Object.entries(space.votes).forEach(([key, status]) => {
      if (!status) return;
      const [dateIso, participantId] = key.split('_');
      if (dateIso) activeDatesSet.add(dateIso);
      if (participantId && participantIdSet.has(participantId)) {
        activeVoterIds.add(participantId);
      }
    });

    const activeCount = activeVoterIds.size;
    const withoutVotes = Math.max(0, totalParticipants - activeCount);
    const statsMap = {};
    const evaluated = [];

    Array.from(activeDatesSet)
      .sort()
      .forEach((dateIso) => {
        let preferred = 0;
        let maybe = 0;
        let unavailable = 0;
        const details = [];

        space.participants.forEach((p) => {
          const status = space.votes[`${dateIso}_${p.id}`];
          if (status === 'preferred') preferred++;
          else if (status === 'maybe') maybe++;
          else if (status === 'unavailable') unavailable++;
          details.push({ ...p, status });
        });

        const availableCount = preferred + maybe;
        const isPerfect =
          activeCount > 0 && unavailable === 0 && availableCount === activeCount;

        const entry = {
          iso: dateIso,
          label: formatDateFull(dateIso),
          preferred,
          maybe,
          unavailable,
          availableCount,
          totalParticipants,
          activeVotersCount: activeCount,
          silentCount: withoutVotes,
          isPerfect,
          details,
        };

        // Im Kalender bleiben auch vergangene Tage sichtbar, im Ranking nicht
        statsMap[dateIso] = entry;
        if (dateIso >= todayIso && (preferred > 0 || maybe > 0 || unavailable > 0)) {
          evaluated.push(entry);
        }
      });

    const sorted = [...evaluated].sort((a, b) => {
      if (b.availableCount !== a.availableCount) return b.availableCount - a.availableCount;
      if (b.preferred !== a.preferred) return b.preferred - a.preferred;
      if (a.unavailable !== b.unavailable) return a.unavailable - b.unavailable;
      return a.iso.localeCompare(b.iso);
    });

    return {
      dayStatsMap: statsMap,
      perfectMatches: sorted.filter((d) => d.isPerfect),
      bestAlternatives: sorted.filter((d) => !d.isPerfect),
      activeVotersCount: activeCount,
      silentCount: withoutVotes,
    };
  }, [space, todayIso]);

  // Eigene markierte Tage für schnelle Übersicht & Sprungfunktion
  const myVotedDays = useMemo(() => {
    if (!currentUser) return [];
    const suffix = `_${currentUser.id}`;
    return Object.entries(space.votes)
      .filter(([key, status]) => key.endsWith(suffix) && Boolean(status))
      .map(([key, status]) => ({
        iso: key.slice(0, -suffix.length),
        status,
      }))
      .sort((a, b) => a.iso.localeCompare(b.iso));
  }, [currentUser, space.votes]);

  // Gefilterte Ergebnislisten ("Nur meine")
  const { visiblePerfectMatches, visibleAlternatives } = useMemo(() => {
    if (!currentUser || !onlyMyAvailable) {
      return {
        visiblePerfectMatches: perfectMatches,
        visibleAlternatives: bestAlternatives,
      };
    }

    const isMine = (item) => {
      const status = space.votes[`${item.iso}_${currentUser.id}`];
      return status === 'preferred' || status === 'maybe';
    };

    return {
      visiblePerfectMatches: perfectMatches.filter(isMine),
      visibleAlternatives: bestAlternatives.filter(isMine),
    };
  }, [currentUser, onlyMyAvailable, perfectMatches, bestAlternatives, space.votes]);

  const inspectedDayStats = useMemo(() => {
    if (currentUser || !inspectedDate) return null;
    if (dayStatsMap[inspectedDate]) return dayStatsMap[inspectedDate];

    return {
      iso: inspectedDate,
      label: formatDateFull(inspectedDate),
      preferred: 0,
      maybe: 0,
      unavailable: 0,
      availableCount: 0,
      totalParticipants: space.participants.length,
      activeVotersCount,
      silentCount,
      isPerfect: false,
      details: space.participants.map((p) => ({ ...p, status: undefined })),
    };
  }, [
    currentUser,
    inspectedDate,
    dayStatsMap,
    space.participants,
    activeVotersCount,
    silentCount,
  ]);

  const surfaceClass = 'bg-surface/75 backdrop-blur-md border border-amber-200/15';

  // Teilnehmer-Kürzel: höchstens 4 Plätze, bei mehr Personen das letzte als "+N"
  const avatarSlots = space.participants.length > MAX_AVATARS ? MAX_AVATARS - 1 : MAX_AVATARS;
  const visibleAvatars = space.participants.slice(0, avatarSlots);
  const hiddenAvatars = space.participants.slice(avatarSlots);

  // Ohne geöffneten Space ist das Formular die Startseite
  const isStartPage = !space.id && !loadError && !notFoundSlug;

  // Der Favorit ist der beste kommende Tag, unabhängig vom Filter "Nur meine"
  const favoriteIso = (perfectMatches[0] || bestAlternatives[0])?.iso ?? null;

  const hasAnyResults = perfectMatches.length > 0 || bestAlternatives.length > 0;
  const hasVisibleResults =
    visiblePerfectMatches.length > 0 || visibleAlternatives.length > 0;

  return (
    <div className="dark">
      <TwilightBackground mood={mood} />

      <div className="min-h-screen font-mono-lofi text-[#EDE8DF] sm:py-6 pb-24">
        <header className="sticky top-0 sm:top-4 z-20 max-w-lg mx-auto bg-chrome/85 backdrop-blur-md border-b sm:border border-amber-200/15 sm:rounded-lg shadow-[0_8px_30px_rgba(0,0,0,0.45)]">
          <div className="px-4 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-6 h-6 text-amber-400 shrink-0" aria-hidden="true" />
              <span className="font-pixel text-base sm:text-lg tracking-tight text-[#EDE8DF]">
                TimeSync
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!isStartPage && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateError('');
                    setAuthError('');
                    setView(view === 'create' ? 'vote' : 'create');
                  }}
                  className="font-pixel text-[11px] px-3 py-1.5 rounded-lg bg-well/70 text-[#EDE8DF] border border-amber-200/15 hover:border-amber-400/40 hover:text-amber-300 transition active:translate-y-[1px]"
                >
                  {view === 'create' ? 'Zurück zum Space' : '+ Neuer Space'}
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
                {moodIndex === 0 ? (
                  <CloudRain className="w-4 h-4" />
                ) : moodIndex === 1 ? (
                  <Waves className="w-4 h-4" />
                ) : (
                  <Sunset className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 pt-5 sm:pt-6 space-y-5">
          {loadingSpace ? (
            <div className={`${surfaceClass} p-10 rounded-lg flex flex-col items-center justify-center gap-3 text-center`}>
              <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              <p className="font-pixel text-xs text-muted">Lade Space...</p>
            </div>
          ) : view === 'create' || isStartPage ? (
            <CreateSpaceForm
              surfaceClass={surfaceClass}
              saving={saving}
              createError={createError}
              onCreateSpace={handleCreateSpace}
            />
          ) : loadError ? (
            <div className={`${surfaceClass} p-6 rounded-lg text-center space-y-4`}>
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div>
                <h1 className="font-pixel text-base text-[#EDE8DF]">Verbindungsfehler</h1>
                <p className="text-xs text-muted mt-1">{loadError}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const slug = new URLSearchParams(window.location.search).get('space');
                    fetchSpaceBySlug(slug, { resetMonth: true });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-amber-500 text-[#12111C] font-pixel text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Erneut versuchen
                </button>
                <button
                  type="button"
                  onClick={goToStartPage}
                  className="px-4 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-[#EDE8DF] font-pixel text-xs"
                >
                  Zur Startseite
                </button>
              </div>
            </div>
          ) : notFoundSlug ? (
            <div className={`${surfaceClass} p-6 rounded-lg text-center space-y-4`}>
              <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
              <div>
                <h1 className="font-pixel text-base text-[#EDE8DF]">Space nicht gefunden</h1>
                <p className="text-xs text-muted mt-1">
                  Der Link <span className="text-amber-300">?space={notFoundSlug}</span> existiert nicht oder wurde gelöscht.
                </p>
              </div>
              <button
                type="button"
                onClick={goToStartPage}
                className="px-4 py-2.5 rounded-lg bg-amber-500 text-[#12111C] font-pixel text-xs"
              >
                + Neuen Space erstellen
              </button>
            </div>
          ) : (
            <>
              <section className={`${surfaceClass} p-5 rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h1 className="font-pixel text-lg sm:text-xl leading-snug text-[#EDE8DF] break-words">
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
                    className="shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#12111C] font-pixel text-[11px] border border-amber-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_2px_10px_rgba(245,158,11,0.22)] active:translate-y-[1px] transition"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                    {copied ? 'Kopiert!' : 'Einladen'}
                  </button>
                </div>

                {/* Teilnehmer-Pills */}
                <div className="mt-4 pt-3.5 border-t border-amber-200/10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    <Users className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                    <span className="font-pixel text-[11px]">
                      {space.participants.length} Teilnehmer
                      {silentCount > 0 && activeVotersCount > 0 && (
                        <span className="font-mono-lofi text-[11px] text-faint">
                          {' '}
                          ({activeVotersCount} aktiv)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex -space-x-0.5 shrink-0">
                    {visibleAvatars.map((p) => (
                      <span
                        key={p.id}
                        title={p.name}
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-[10px] font-bold ring-1 ring-surface ${
                          currentUser?.id === p.id
                            ? 'bg-[#373A54] text-indigo-100 border border-indigo-300/60'
                            : 'bg-chip text-[#EDE8DF] border border-amber-200/20'
                        }`}
                      >
                        {p.name.slice(0, 2).toUpperCase()}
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
                </div>
              </section>

              {/* SCHNELL-LOGIN */}
              {!currentUser && (
                <form
                  onSubmit={handleJoin}
                  className={`${surfaceClass} border-amber-400/30 p-5 rounded-lg space-y-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.4),inset_0_0_24px_rgba(245,158,11,0.04)]`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 font-pixel text-sm text-amber-300">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <span>Wie heißt du?</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      Danach kannst du im Kalender deine Tage eintragen.
                    </p>
                  </div>

                  <input
                    type="text"
                    required
                    placeholder="Dein Vorname..."
                    maxLength={40}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-[#EDE8DF] placeholder:text-muted/80 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
                  />

                  {space.hasPin && (
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      placeholder="Space-PIN eingeben"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-[#EDE8DF] placeholder:text-muted/80 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
                    />
                  )}

                  {authError && (
                    <p className="text-xs text-rose-300 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400" /> {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-[#12111C] font-pixel text-xs tracking-wide border border-amber-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_3px_14px_rgba(245,158,11,0.22)] transition active:translate-y-[1px]"
                  >
                    {saving ? 'Trete bei...' : 'Jetzt Tage im Kalender wählen'}
                  </button>
                </form>
              )}

              {/* INTERAKTIVER KALENDER */}
              <CalendarGrid
                key={space.slug}
                surfaceClass={surfaceClass}
                currentMonth={currentMonth}
                onChangeMonth={setCurrentMonth}
                currentUser={currentUser}
                votes={space.votes}
                dayStatsMap={dayStatsMap}
                highlight={highlight}
                inspectedDate={inspectedDate}
                onInspectDate={setInspectedDate}
                inspectedDayStats={inspectedDayStats}
                onApplyBatchVote={handleApplyBatchVote}
                favoriteIso={favoriteIso}
                onSwitchUser={() => {
                  localStorage.removeItem(`tf_user_${space.slug}`);
                  setCurrentUser(null);
                  setOnlyMyAvailable(false);
                }}
                voteError={voteError}
              />

              {/* MEINE TAGE ZUSAMMENFASSUNG */}
              {currentUser && (
                <MyDaysSummary
                  surfaceClass={surfaceClass}
                  myVotedDays={myVotedDays}
                  onJumpToDate={jumpToDateMonth}
                />
              )}

              {/* LIVE-ERGEBNISLISTE */}
              <section className="space-y-4 pt-2">
                {currentUser && hasAnyResults && (
                  <div className="flex items-center justify-end px-1">
                    <button
                      type="button"
                      onClick={() => setOnlyMyAvailable((prev) => !prev)}
                      aria-pressed={onlyMyAvailable}
                      className={`inline-flex items-center gap-1.5 font-pixel text-[10px] px-2.5 py-1 rounded-md border transition ${
                        onlyMyAvailable
                          ? 'bg-[#2B2E42] text-indigo-100 border-indigo-300/60'
                          : 'bg-well/75 text-muted border-amber-200/15 hover:text-amber-300 hover:border-amber-400/40'
                      }`}
                    >
                      <Filter className="w-3 h-3" />
                      <span>{onlyMyAvailable ? 'Nur meine: An' : 'Nur meine'}</span>
                    </button>
                  </div>
                )}

                {!hasAnyResults ? (
                  <div className="text-center py-8 px-4 rounded-lg border border-dashed border-amber-200/20 bg-surface/50 text-xs sm:text-sm text-muted">
                    Noch keine kommenden Tage eingetragen. Markiere oben im Kalender deine verfügbaren Tage!
                  </div>
                ) : !hasVisibleResults ? (
                  <div className="text-center py-6 px-4 rounded-lg border border-dashed border-amber-200/20 bg-surface/50 text-xs text-muted space-y-2">
                    <p>Keine Treffer für deine verfügbaren Tage.</p>
                    <button
                      type="button"
                      onClick={() => setOnlyMyAvailable(false)}
                      className="font-pixel text-[10px] text-amber-300 underline underline-offset-4"
                    >
                      Alle Tage anzeigen
                    </button>
                  </div>
                ) : (
                  <>
                    {visiblePerfectMatches.length > 0 && (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 px-1 text-emerald-300">
                          <Trophy className="w-4 h-4 text-amber-400" />
                          <h2 className="font-pixel text-xs uppercase tracking-wider">
                            100 % Match · Alle können!
                          </h2>
                        </div>

                        {visiblePerfectMatches.slice(0, shownPerfect).map((item) => (
                          <ResultCard
                            key={item.iso}
                            item={item}
                            isTop={item.iso === favoriteIso}
                            isPerfect
                            onJumpToDate={() => jumpToDateMonth(item.iso)}
                          />
                        ))}
                        {visiblePerfectMatches.length > shownPerfect && (
                          <button
                            type="button"
                            onClick={() => setShownPerfect((n) => n + RESULTS_STEP)}
                            className="w-full py-2.5 rounded-lg border border-amber-200/15 text-xs text-muted hover:text-amber-300 hover:border-amber-400/40 transition"
                          >
                            Mehr anzeigen ({visiblePerfectMatches.length - shownPerfect} weitere)
                          </button>
                        )}
                      </div>
                    )}

                    {visibleAlternatives.length > 0 && (
                      <div className="space-y-2.5">
                        <h2 className="px-1 font-pixel text-xs uppercase tracking-wider text-muted">
                          {visiblePerfectMatches.length > 0 ? 'Weitere Tage' : 'Beste Tage'}
                        </h2>

                        {visibleAlternatives.slice(0, shownOthers).map((item) => (
                          <ResultCard
                            key={item.iso}
                            item={item}
                            isTop={item.iso === favoriteIso}
                            isPerfect={false}
                            onJumpToDate={() => jumpToDateMonth(item.iso)}
                          />
                        ))}
                        {visibleAlternatives.length > shownOthers && (
                          <button
                            type="button"
                            onClick={() => setShownOthers((n) => n + RESULTS_STEP)}
                            className="w-full py-2.5 rounded-lg border border-amber-200/15 text-xs text-muted hover:text-amber-300 hover:border-amber-400/40 transition"
                          >
                            Mehr anzeigen ({visibleAlternatives.length - shownOthers} weitere)
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            </>
          )}

          <footer className="pt-3 pb-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[11px] text-muted">
            <span>☕ Spätabends planen · Live-Sync</span>
            <span aria-hidden="true">·</span>
            <a
              href="/datenschutz.html"
              target="_blank"
              rel="noopener"
              className="hover:text-amber-300 underline underline-offset-4"
            >
              Datenschutz
            </a>
          </footer>
        </main>
      </div>
    </div>
  );
}
