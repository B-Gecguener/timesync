/*
 * Calendar (Monday to Sunday) with two views:
 * - Month: tap a day to open its hours. Long press / drag (mouse: drag) selects several days,
 *   which then get the same times at once (whole day, daytime or evening).
 *   A day is coloured by your strongest vote that day; dots show how the others voted.
 * - Day: the hour list (DayHours) for entering exact times.
 * Does not talk to the database itself; votes are passed up to App.
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Trash2, X, AlertCircle, Trophy, Hand } from 'lucide-react';
import {
  toIsoDate,
  parseIsoDate,
  getDateRange,
  formatDateFull,
  formatDateShort,
  formatMonthTitle,
  WEEKDAYS,
} from '../utils/dateHelpers';
import { STATUS_CONFIG } from '../constants/voting';
import { HOUR_PRESETS, formatPresetHours } from '../constants/hours';
import { buildDayResult, strongestStatus } from '../utils/availability';
import useDragSelection from '../hooks/useDragSelection';
import DayHours from './DayHours';
import VoteButtons from './VoteButtons';

const sortDates = (list) => [...list].sort();

// Merkt sich auf diesem Gerät, dass jemand schon einmal mehrere Tage auf einmal eingetragen hat.
// Danach verschwindet der Hinweis "Gedrückt halten und ziehen …".
const MULTI_DAY_KEY = 'tf_multiday_learned';
const loadMultiDayLearned = () => {
  try {
    return localStorage.getItem(MULTI_DAY_KEY) === '1';
  } catch {
    return false;
  }
};
const saveMultiDayLearned = () => {
  try {
    localStorage.setItem(MULTI_DAY_KEY, '1');
  } catch {
    // z. B. privater Modus: der Hinweis bleibt dann eben sichtbar
  }
};

export default function CalendarGrid({
  surfaceClass,
  currentMonth,
  favoriteIsos = [],
  todayIso,
  onChangeMonth,
  currentUser,
  highlight,
  votesByDate,
  participants,
  activeCount,
  onApplyVote,
  onDayOpenChange,
  voteError,
}) {
  const [openDay, setOpenDay] = useState(null);
  const [presetId, setPresetId] = useState(HOUR_PRESETS[0].id);
  const [multiDayLearned, setMultiDayLearned] = useState(loadMultiDayLearned);
  const sectionRef = useRef(null);

  const selection = useDragSelection({
    enabled: Boolean(currentUser),
    getRange: getDateRange,
    sort: sortDates,
    // Ohne laufende Auswahl öffnet Antippen den Tag, sonst kommt er zur Auswahl dazu
    onTap: (iso) => {
      if (selection.selected.length > 0) selection.toggleItem(iso);
      else setOpenDay(iso);
    },
    onGuestTap: (iso) => setOpenDay(iso),
  });
  const { selected, setSelected, activeSet, gridProps, barIsArmed } = selection;

  // App blendet die Ergebnisliste aus, solange ein Tag offen ist
  useEffect(() => {
    onDayOpenChange?.(Boolean(openDay));
  }, [openDay, onDayOpenChange]);
  useEffect(() => () => onDayOpenChange?.(false), [onDayOpenChange]);

  // Auswahl beim Nutzerwechsel zurücksetzen
  useEffect(() => {
    setSelected([]);
  }, [currentUser?.id, setSelected]);

  // Von außen angesprungenen Tag (Ergebnis, "Meine Tage") öffnen und ins Bild holen
  useEffect(() => {
    if (!highlight) return;
    setSelected([]);
    setOpenDay(highlight.iso);
    // Mit Zeitfenster scrollt die Tagesansicht selbst (Fenster in die Mitte), sonst hier an den Anfang
    if (highlight.start != null) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    sectionRef.current?.scrollIntoView?.({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [highlight, setSelected]);

  // Stimmen nur von Personen, die noch im Space sind
  const dayVotesFor = (iso) => {
    const day = votesByDate[iso] || {};
    const result = {};
    participants.forEach((p) => {
      if (day[p.id]) result[p.id] = day[p.id];
    });
    return result;
  };

  const openDayVotes = openDay ? dayVotesFor(openDay) : null;
  const openDayResult = openDay
    ? buildDayResult(openDay, openDayVotes, participants, activeCount)
    : null;

  const shiftDay = (delta) => {
    const d = parseIsoDate(openDay);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
    setOpenDay(toIsoDate(next.getFullYear(), next.getMonth(), next.getDate()));
    if (next.getMonth() !== currentMonth.getMonth() || next.getFullYear() !== currentMonth.getFullYear()) {
      onChangeMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  };

  // Kalender-Zellen für den aktuellen Monat berechnen
  const calendarCells = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells = [];

    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, iso: toIsoDate(year, month, day) });
    }
    return cells;
  }, [currentMonth]);

  const preset = HOUR_PRESETS.find((p) => p.id === presetId) || HOUR_PRESETS[0];

  const handleVoteAction = (status) => {
    if (selected.length === 0 || !barIsArmed()) return;
    const dates = [...selected];
    setSelected([]);
    onApplyVote(dates, preset.hours, status);
    // Einmal für mehrere Tage eingetragen: Hinweis ab jetzt ausblenden
    if (dates.length > 1 && !multiDayLearned) {
      setMultiDayLearned(true);
      saveMultiDayLearned();
    }
  };

  // Zusammenhängende Tage als Zeitspanne zeigen, verstreute Tage einzeln aufzählen
  const selectionInfo = (() => {
    const count = selected.length;
    if (count === 0) return { title: '', text: '' };
    if (count === 1) return { title: 'Ausgewählter Tag', text: formatDateFull(selected[0]) };

    const first = selected[0];
    const last = selected[count - 1];
    if (getDateRange(first, last).length === count) {
      return {
        title: 'Ausgewählte Zeitspanne',
        // Gleicher Monat: "22.–24. Dez." statt "22. Dez. – 24. Dez.", damit es in eine Zeile passt
        text:
          first.slice(0, 7) === last.slice(0, 7)
            ? `${count} Tage (${Number(first.slice(8))}.–${formatDateShort(last)})`
            : `${count} Tage (${formatDateShort(first)} – ${formatDateShort(last)})`,
      };
    }
    return {
      title: 'Ausgewählte Tage',
      text: count <= 3 ? selected.map((iso) => formatDateShort(iso)).join(', ') : `${count} Tage`,
    };
  })();

  const hasExistingVotesInSelection =
    Boolean(currentUser) &&
    selected.some((iso) => {
      const mine = votesByDate[iso]?.[currentUser.id];
      return mine && preset.hours.some((h) => mine[h]);
    });

  const isMultiSelecting = selected.length > 0;
  // "Heute" nur zeigen, wenn gerade ein anderer Monat offen ist
  const isCurrentMonth =
    todayIso.slice(0, 7) ===
    `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;

  return (
    <section ref={sectionRef} className="space-y-3 scroll-mt-20">
      {voteError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded-lg px-3 py-2 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" /> {voteError}
        </p>
      )}

      <div className={`${surfaceClass} p-4 rounded-lg space-y-3.5 select-none shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}>
        {openDay ? (
          <DayHours
            // Neuer Tag oder Nutzerwechsel: frische Stundenauswahl
            key={`${openDay}_${currentUser?.id ?? ''}`}
            iso={openDay}
            currentUser={currentUser}
            dayVotes={openDayVotes}
            activeCount={activeCount}
            groupSize={participants.length}
            dayResult={openDayResult}
            isFavorite={favoriteIsos.includes(openDay)}
            highlight={highlight}
            onBack={() => setOpenDay(null)}
            onShiftDay={shiftDay}
            onApplyVote={onApplyVote}
          />
        ) : (
          <>
            {/* Monat links, rechts "Heute" (nur wenn ein anderer Monat offen ist) und Blättern */}
            <div className="flex items-center gap-2">
              <span className="flex-1 min-w-0 font-pixel text-sm sm:text-base leading-tight capitalize text-ink break-words">
                {formatMonthTitle(currentMonth)}
              </span>
              {!isCurrentMonth && (
                <button
                  type="button"
                  onClick={() => onChangeMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
                  className="shrink-0 h-9 px-2.5 rounded-lg bg-well/70 border border-amber-200/15 text-xs text-ink hover:border-amber-400/40 hover:text-amber-300 transition"
                >
                  Heute
                </button>
              )}
              <div className="shrink-0 inline-flex rounded-lg bg-well/70 border border-amber-200/15 overflow-hidden divide-x divide-amber-200/10">
                <button
                  type="button"
                  aria-label="Vorheriger Monat"
                  onClick={() => onChangeMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                  className="w-10 h-9 inline-flex items-center justify-center text-ink hover:bg-well-hover/80 hover:text-amber-300 transition"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Nächster Monat"
                  onClick={() => onChangeMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                  className="w-10 h-9 inline-flex items-center justify-center text-ink hover:bg-well-hover/80 hover:text-amber-300 transition"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Gäste: Hinweis bleibt über dem Kalender, damit klar ist, warum man nichts eintragen kann */}
            {!currentUser && (
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2.5">
                <p className="text-[11px] text-muted leading-snug">
                  Tippe auf einen Tag, um zu sehen, wer wann kann. Eigene Zeiten kannst du eintragen, sobald du deinen Namen eingegeben hast.
                </p>
              </div>
            )}

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((dayName) => (
                <div key={dayName} className="text-[11px] text-muted py-1">
                  {dayName}
                </div>
              ))}
            </div>

            <div {...gridProps} className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="aspect-square" />;

                const { day, iso } = cell;
                const dayVotes = votesByDate[iso] || {};
                const mine = currentUser ? dayVotes[currentUser.id] : null;
                // Eigene Stimme färbt das Feld (stärkste Stimme des Tages), die genauen Stunden stehen im Tag
                const myStatus = strongestStatus(mine);
                const myCfg = myStatus ? STATUS_CONFIG[myStatus] : null;
                const isSelected = activeSet.has(iso);
                const isToday = iso === todayIso;
                const isFavorite = favoriteIsos.includes(iso);
                const isPast = iso < todayIso;

                // Punkte = Stimmen der anderen (Gäste: aller) an diesem Tag
                const others = Object.entries(dayVotes).filter(([id]) => !currentUser || id !== currentUser.id);
                const dots = ['preferred', 'maybe', 'unavailable'].filter((key) =>
                  others.some(([, hourMap]) => Object.values(hourMap).includes(key))
                );

                return (
                  <button
                    key={iso}
                    type="button"
                    data-sel={iso}
                    aria-label={isFavorite ? `${formatDateFull(iso)} (Favorit)` : formatDateFull(iso)}
                    aria-pressed={isSelected}
                    onPointerDown={(e) => selection.onItemPointerDown(e, iso)}
                    onKeyDown={(e) => {
                      if (e.key !== ' ' && e.key !== 'Enter') return;
                      e.preventDefault();
                      // Enter öffnet den Tag, Leertaste wählt ihn für mehrere Tage aus
                      if (currentUser && (e.key === ' ' || isMultiSelecting)) selection.toggleItem(iso);
                      else setOpenDay(iso);
                    }}
                    // Tage ohne eigene Stimme ohne Kasten; vergangene Tage gedimmt; heute mit Kästchen um die Zahl;
                    // der Favorit nur mit Pokal (kein Amber-Rahmen neben dem gelben "Notfalls")
                    className={`relative aspect-square rounded-lg border flex flex-col items-center justify-between p-1 transition ${
                      myCfg
                        ? myCfg.dayClass
                        : isToday
                          ? 'border-transparent text-ink hover:bg-well-hover/60 hover:border-amber-200/20'
                          : `border-transparent hover:bg-well-hover/60 hover:border-amber-200/20 ${
                              isPast ? 'text-ink/35' : 'text-ink'
                            }`
                    } ${isSelected ? 'ring-2 ring-indigo-300/70 shadow-[0_0_14px_rgba(165,180,252,0.35)] scale-[1.03] z-10' : ''}`}
                  >
                    {isFavorite && (
                      <span className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 rounded-full bg-amber-400 text-on-accent inline-flex items-center justify-center shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
                        <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                      </span>
                    )}
                    <span
                      // Heute: Zahl in einem hellen Kästchen. Neutral statt Amber, damit es nicht wie
                      // "Notfalls" aussieht. Die negativen Ränder halten die Zahl auf derselben Höhe wie
                      // an den anderen Tagen (kein mt-0.5 hier, sonst rutscht sie 4px tiefer)
                      className={`text-xs font-bold leading-none ${
                        isToday
                          ? 'mt-0 -mb-[2px] h-4 sm:-mt-px sm:-mb-[3px] sm:h-[18px] min-w-[20px] px-1 inline-flex items-center justify-center rounded-[5px] bg-ink/95 text-slate-950'
                          : 'mt-0.5'
                      }`}
                    >
                      {day}
                    </span>

                    {dots.length > 0 ? (
                      <div className="flex items-center gap-0.5 mb-0.5">
                        {dots.map((key) => (
                          <span key={key} className={`w-1.5 h-1.5 rounded-xs ${STATUS_CONFIG[key].dotClass}`} />
                        ))}
                      </div>
                    ) : (
                      <span className="h-2" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Bedienhinweis direkt unter den Tagen, mit Hand-Symbol, damit er nicht wie ein
                weiterer Legenden-Eintrag aussieht. Die Farblegende steht als Nachschlagezeile ganz unten. */}
            {/* Den Grundhinweis gibt es nur, bis man es einmal gemacht hat; während einer
                Auswahl bleibt der Hinweis zum Antippen weiterer Tage immer sichtbar */}
            {currentUser && (isMultiSelecting || !multiDayLearned) && (
              <p className="flex items-start gap-2 text-[11px] leading-snug text-faint text-balance">
                <Hand className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
                <span>
                  {isMultiSelecting
                    ? 'Weitere Tage antippen, um sie hinzuzufügen oder zu entfernen.'
                    : 'Gedrückt halten und ziehen für mehrere Tage'}
                </span>
              </p>
            )}
            <div className="pt-3 border-t border-amber-200/10 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-xs ${cfg.dotClass}`} />
                  {cfg.label}
                </span>
              ))}
            </div>
          </>
        )}
      </div>

      {/* AKTIONSLEISTE FÜR MEHRERE TAGE */}
      {currentUser && !openDay && isMultiSelecting && (
        <div className="sticky bottom-3 z-20 bg-bar/95 backdrop-blur-md p-3 rounded-lg border border-amber-400/60 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_20px_rgba(245,158,11,0.12)] space-y-2.5">
          {/* Eine Zeile: Auswahl links, Löschen/Schließen rechts (Überschrift nur für Screenreader) */}
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 font-bold text-sm text-ink leading-snug">
              <span className="sr-only">{selectionInfo.title}: </span>
              {selectionInfo.text}
            </p>

            <div className="flex items-center gap-1">
              {hasExistingVotesInSelection && (
                <button
                  type="button"
                  onClick={() => handleVoteAction(null)}
                  title={`${preset.label} an diesen Tagen löschen`}
                  aria-label={`${preset.label} an diesen Tagen löschen`}
                  className="p-1.5 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-rose-300 hover:border-rose-400/40 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (barIsArmed()) setSelected([]);
                }}
                aria-label="Auswahl aufheben"
                className="p-1.5 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-ink hover:border-amber-200/35 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Uhrzeit als eine schmale Leiste (wie die Schnellauswahl in der Tagesansicht) */}
          <div
            className="grid grid-cols-3 rounded-lg border border-amber-200/15 bg-well/80 overflow-hidden divide-x divide-amber-200/10"
            role="group"
            aria-label="Uhrzeit für alle ausgewählten Tage"
          >
            {HOUR_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === preset.id}
                onClick={() => setPresetId(p.id)}
                className={`py-1 text-[11px] leading-tight transition ${
                  p.id === preset.id
                    ? 'bg-amber-500/20 text-amber-200'
                    : 'text-muted hover:text-ink hover:bg-well-hover/60'
                }`}
              >
                {p.label}
                <span className="block text-[10px] opacity-75">{formatPresetHours(p)}</span>
              </button>
            ))}
          </div>

          <VoteButtons onVote={handleVoteAction} />
        </div>
      )}
    </section>
  );
}
