/*
 * Monthly calendar (Monday to Sunday).
 * - Switch months or jump to today
 * - Select days by tapping, dragging or keyboard, then set or delete your vote
 * - Coloured dots show how the group voted on each day
 * - Visitors who haven't joined can tap a day to see who voted what
 * Does not talk to the database itself; votes are passed up to App.
 */

import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Trash2, X, AlertCircle, Trophy } from 'lucide-react';
import {
  toIsoDate,
  getDateRange,
  formatDateFull,
  formatDateShort,
  formatMonthTitle,
  WEEKDAYS,
} from '../utils/dateHelpers';
import { STATUS_CONFIG } from '../constants/voting';
import ResultCard from './ResultCard';

// Auf dem Handy startet Ziehen erst nach langem Drücken, damit Scrollen über dem Kalender möglich bleibt
const LONG_PRESS_MS = 350;
// Bewegt sich der Finger vorher weiter als das, ist es ein Scrollen und keine Auswahl
const SCROLL_SLOP_PX = 10;
// So lange ignoriert die Aktionsleiste Klicks, nachdem sie erschienen ist: Sie springt beim Antippen
// eines Tages unter den Finger, und der Klick danach würde sonst gleich einen Button treffen
const BAR_ARM_MS = 400;
// Stärke des Vibrationsimpulses beim langen Drücken (nur Android)
const VIBRATE_MS = 30;

export default function CalendarGrid({
  surfaceClass,
  currentMonth,
  favoriteIso,
  onChangeMonth,
  currentUser,
  highlight,
  votes,
  dayStatsMap,
  inspectedDate,
  onInspectDate,
  inspectedDayStats,
  onApplyBatchVote,
  onSwitchUser,
  voteError,
}) {
  const [selectedDates, setSelectedDates] = useState([]);
  const [dragPreviewDates, setDragPreviewDates] = useState([]);
  const dragStartRef = useRef(null);
  const dragCurrentRef = useRef(null);
  const dragPreviewRef = useRef([]);
  const hasDraggedRef = useRef(false);
  const dragActiveRef = useRef(false); // Ziehen läuft (Maus sofort, Touch nach langem Drücken)
  const pointerTypeRef = useRef('mouse');
  const pressStartRef = useRef({ x: 0, y: 0 });
  const longPressTimerRef = useRef(null);
  const barShownAtRef = useRef(0);
  const gridRef = useRef(null);
  const [flashIso, setFlashIso] = useState(null);

  // Auswahl beim Nutzerwechsel zurücksetzen
  useEffect(() => {
    setSelectedDates([]);
    setDragPreviewDates([]);
  }, [currentUser?.id]);

  // Von außen angesprungenen Tag (Ergebniskarte, "Meine Tage") ins Bild holen und kurz hervorheben
  useEffect(() => {
    if (!highlight) return;
    const cell = gridRef.current?.querySelector(`[data-date="${highlight.iso}"]`);
    if (!cell) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cell.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    setFlashIso(highlight.iso);
    const timer = setTimeout(() => setFlashIso(null), 1800);
    return () => clearTimeout(timer);
  }, [highlight]);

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

  // Drag-Handler
  const handleCalendarPointerDown = (e, dateIso) => {
    if (!currentUser) {
      onInspectDate((prev) => (prev === dateIso ? null : dateIso));
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    clearTimeout(longPressTimerRef.current);
    dragStartRef.current = dateIso;
    dragCurrentRef.current = dateIso;
    dragPreviewRef.current = [dateIso];
    hasDraggedRef.current = false;
    pointerTypeRef.current = e.pointerType;
    pressStartRef.current = { x: e.clientX, y: e.clientY };

    if (e.pointerType === 'touch') {
      // Erst nach langem Drücken zieht der Finger eine Auswahl, vorher scrollt die Seite
      dragActiveRef.current = false;
      longPressTimerRef.current = setTimeout(() => {
        dragActiveRef.current = true;
        setDragPreviewDates([dateIso]);
        navigator.vibrate?.(VIBRATE_MS);
      }, LONG_PRESS_MS);
    } else {
      dragActiveRef.current = true;
      setDragPreviewDates([dateIso]);
    }
  };

  const handleCalendarPointerMove = (e) => {
    if (!dragStartRef.current || !currentUser) return;

    if (!dragActiveRef.current) {
      const moved = Math.hypot(e.clientX - pressStartRef.current.x, e.clientY - pressStartRef.current.y);
      if (moved > SCROLL_SLOP_PX) cancelCalendarSelection();
      return;
    }

    const target = document.elementFromPoint(e.clientX, e.clientY);
    const cell = target?.closest?.('[data-date]');
    const hoveredIso = cell?.getAttribute('data-date');

    if (hoveredIso && hoveredIso !== dragCurrentRef.current) {
      hasDraggedRef.current = true;
      dragCurrentRef.current = hoveredIso;
      const range = getDateRange(dragStartRef.current, hoveredIso);
      dragPreviewRef.current = range;
      setDragPreviewDates(range);
    }
  };

  // Geste abbrechen, ohne die Auswahl zu ändern (z. B. wenn der Browser zu scrollen beginnt)
  const cancelCalendarSelection = useCallback(() => {
    clearTimeout(longPressTimerRef.current);
    dragStartRef.current = null;
    dragCurrentRef.current = null;
    dragPreviewRef.current = [];
    hasDraggedRef.current = false;
    dragActiveRef.current = false;
    setDragPreviewDates([]);
  }, []);

  const finishCalendarSelection = useCallback(() => {
    if (!dragStartRef.current) return;
    const startIso = dragStartRef.current;
    const didDrag = hasDraggedRef.current;
    const preview = dragPreviewRef.current;

    cancelCalendarSelection();

    if (didDrag) {
      setSelectedDates((prev) => Array.from(new Set([...prev, ...preview])).sort());
    } else {
      setSelectedDates((prev) =>
        prev.includes(startIso) ? prev.filter((d) => d !== startIso) : [...prev, startIso].sort()
      );
    }
  }, [cancelCalendarSelection]);

  // Globales Loslassen abfangen, damit Ziehen außerhalb des Rasters nicht hängenbleibt
  useEffect(() => {
    window.addEventListener('pointerup', finishCalendarSelection);
    window.addEventListener('pointercancel', cancelCalendarSelection);
    return () => {
      window.removeEventListener('pointerup', finishCalendarSelection);
      window.removeEventListener('pointercancel', cancelCalendarSelection);
      clearTimeout(longPressTimerRef.current);
    };
  }, [finishCalendarSelection, cancelCalendarSelection]);

  // Während einer Auswahl (nach langem Drücken) darf der Finger die Seite nicht mitscrollen
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const blockScrollWhileSelecting = (e) => {
      if (dragActiveRef.current && dragStartRef.current && e.cancelable) e.preventDefault();
    };
    grid.addEventListener('touchmove', blockScrollWhileSelecting, { passive: false });
    return () => grid.removeEventListener('touchmove', blockScrollWhileSelecting);
  }, []);

  const barIsArmed = () => performance.now() - barShownAtRef.current > BAR_ARM_MS;

  // Merken, wann die Aktionsleiste erscheint (vor dem Klick, der auf das Antippen folgt)
  const hasSelection = selectedDates.length > 0;
  useLayoutEffect(() => {
    if (hasSelection) barShownAtRef.current = performance.now();
  }, [hasSelection]);

  const handleVoteAction = (status) => {
    if (selectedDates.length === 0 || !barIsArmed()) return;
    const datesToUpdate = [...selectedDates];
    setSelectedDates([]);
    onApplyBatchVote(datesToUpdate, status);
  };

  // Zusammenhängende Tage als Zeitspanne zeigen, verstreute Tage einzeln aufzählen
  const selectionInfo = useMemo(() => {
    const count = selectedDates.length;
    if (count === 0) return { title: '', text: '' };
    if (count === 1) return { title: 'Ausgewählter Tag', text: formatDateFull(selectedDates[0]) };

    const first = selectedDates[0];
    const last = selectedDates[count - 1];
    if (getDateRange(first, last).length === count) {
      return {
        title: 'Ausgewählte Zeitspanne',
        text: `${count} Tage (${formatDateShort(first)} – ${formatDateShort(last)})`,
      };
    }
    return {
      title: 'Ausgewählte Tage',
      text: count <= 3 ? selectedDates.map((iso) => formatDateShort(iso)).join(', ') : `${count} Tage`,
    };
  }, [selectedDates]);

  const activeSelectionSet = useMemo(
    () => new Set([...selectedDates, ...dragPreviewDates]),
    [selectedDates, dragPreviewDates]
  );

  const hasExistingVotesInSelection = useMemo(() => {
    if (!currentUser) return false;
    return selectedDates.some((iso) => Boolean(votes[`${iso}_${currentUser.id}`]));
  }, [currentUser, selectedDates, votes]);

  const todayIso = toIsoDate(
    new Date().getFullYear(),
    new Date().getMonth(),
    new Date().getDate()
  );

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="font-pixel text-xs uppercase tracking-wider text-muted">
          {currentUser ? `Kalender (${currentUser.name})` : 'Space-Kalender'}
        </h2>
        {currentUser && (
          <button
            type="button"
            onClick={onSwitchUser}
            className="text-xs text-muted hover:text-amber-300 underline decoration-amber-400/40 underline-offset-4 transition"
          >
            Wechseln
          </button>
        )}
      </div>

      {voteError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded-lg px-3 py-2 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" /> {voteError}
        </p>
      )}

      <div
        className={`${surfaceClass} p-4 rounded-lg space-y-3.5 select-none shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Vorheriger Monat"
            onClick={() =>
              onChangeMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
            }
            className="p-2 rounded-lg bg-well/70 border border-amber-200/15 text-[#EDE8DF] hover:border-amber-400/40 hover:text-amber-300 transition active:translate-y-[1px]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <span className="font-pixel text-sm sm:text-base capitalize text-[#EDE8DF]">
              {formatMonthTitle(currentMonth)}
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
              }
              className="font-pixel text-[10px] px-2 py-0.5 rounded-md bg-well/80 border border-amber-200/15 text-muted hover:text-amber-300 hover:border-amber-400/40 transition"
            >
              Heute
            </button>
          </div>

          <button
            type="button"
            aria-label="Nächster Monat"
            onClick={() =>
              onChangeMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
            }
            className="p-2 rounded-lg bg-well/70 border border-amber-200/15 text-[#EDE8DF] hover:border-amber-400/40 hover:text-amber-300 transition active:translate-y-[1px]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {currentUser ? (
          <p className="text-[11px] text-muted text-center">
            Tage antippen · gedrückt halten und ziehen für einen Zeitraum
          </p>
        ) : (
          <div className="rounded-lg border border-amber-400/30 bg-amber-400/5 px-3 py-2.5">
            <p className="text-[11px] text-muted leading-snug">
              Tippe auf einen Tag, um zu sehen, wer kann. Eigene Tage kannst du eintragen, sobald du deinen Namen eingegeben hast.
            </p>
          </div>
        )}

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((dayName) => (
            <div
              key={dayName}
              className="font-pixel text-[10px] uppercase text-muted py-1"
            >
              {dayName}
            </div>
          ))}
        </div>

        <div
          ref={gridRef}
          onPointerMove={handleCalendarPointerMove}
          onContextMenu={(e) => {
            // Langes Drücken am Handy soll kein Kontextmenü öffnen
            if (pointerTypeRef.current === 'touch') e.preventDefault();
          }}
          style={{
            touchAction: currentUser ? 'pan-y pinch-zoom' : 'auto',
            WebkitTouchCallout: 'none',
          }}
          className="grid grid-cols-7 gap-1.5"
        >
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="aspect-square" />;
            }

            const { day, iso } = cell;
            const myVote = currentUser ? votes[`${iso}_${currentUser.id}`] : null;
            const myCfg = myVote ? STATUS_CONFIG[myVote] : null;
            const isSelected = activeSelectionSet.has(iso);
            const isInspected = !currentUser && inspectedDate === iso;
            const isToday = iso === todayIso;
            const stats = dayStatsMap[iso];
            const isFavorite = iso === favoriteIso;
            // Mit Namen zeigen die Punkte nur die anderen, die eigene Wahl steht in der Feldfarbe
            const dots = stats
              ? ['preferred', 'maybe', 'unavailable'].filter((key) =>
                  currentUser
                    ? stats.details.some((d) => d.id !== currentUser.id && d.status === key)
                    : stats[key] > 0
                )
              : [];

            return (
              <button
                key={iso}
                type="button"
                data-date={iso}
                aria-label={isFavorite ? `${formatDateFull(iso)} (Favorit)` : formatDateFull(iso)}
                aria-pressed={isSelected}
                onPointerDown={(e) => handleCalendarPointerDown(e, iso)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    if (!currentUser) {
                      onInspectDate((prev) => (prev === iso ? null : iso));
                    } else {
                      setSelectedDates((prev) =>
                        prev.includes(iso)
                          ? prev.filter((d) => d !== iso)
                          : [...prev, iso].sort()
                      );
                    }
                  }
                }}
                className={`relative aspect-square rounded-lg border flex flex-col items-center justify-between p-1 transition ${
                  myCfg
                    ? myCfg.dayClass
                    : 'bg-well/65 border-amber-200/10 text-[#EDE8DF] hover:bg-well-hover/80 hover:border-amber-200/25'
                } ${isSelected || isInspected ? 'ring-2 ring-indigo-300/70 shadow-[0_0_14px_rgba(165,180,252,0.35)] scale-[1.03] z-10' : ''} ${isFavorite ? 'outline-2 -outline-offset-1 outline-amber-400/90' : ''} ${flashIso === iso ? 'day-flash' : ''}`}
              >
                {isFavorite && (
                  <span className="absolute -top-1.5 -right-1.5 z-10 w-4 h-4 rounded-full bg-amber-400 text-[#12111C] inline-flex items-center justify-center shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
                    <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                )}
                <span
                  className={`text-xs font-bold leading-none mt-0.5 ${
                    isToday
                      ? 'underline decoration-amber-400 decoration-2 underline-offset-2'
                      : ''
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

        {/* Legende: Punkte zeigen die Stimmen der anderen (die eigenen Tage erkennt man an der Feldfarbe) */}
        <div className="pt-3 border-t border-amber-200/10 space-y-1.5 text-[11px] text-muted">
          <div className="font-pixel text-[11px] uppercase tracking-wider text-[#EDE8DF]/80">
            {currentUser ? 'Punkte = Stimmen der anderen' : 'Alle Teilnehmer'}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-xs ${cfg.dotClass}`} />
                {cfg.label}
              </span>
            ))}
            {favoriteIso && (
              <span className="inline-flex items-center gap-1.5">
                <Trophy className="w-3 h-3 text-amber-300" aria-hidden="true" />
                Favorit
              </span>
            )}
          </div>
        </div>
      </div>

      {/* AKTIONSLEISTE FÜR AUSGEWÄHLTE ZEITSPANNE */}
      {currentUser && selectedDates.length > 0 && (
        <div className="sticky bottom-3 z-20 bg-bar/95 backdrop-blur-md p-4 rounded-lg border border-amber-400/60 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_20px_rgba(245,158,11,0.12)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-pixel text-[10px] uppercase tracking-wider text-amber-400">
                {selectionInfo.title}
              </span>
              <div className="font-bold text-sm text-[#EDE8DF]">{selectionInfo.text}</div>
            </div>

            <div className="flex items-center gap-1">
              {hasExistingVotesInSelection && (
                <button
                  type="button"
                  onClick={() => handleVoteAction(null)}
                  title="Auswahl im Kalender löschen"
                  className="p-2 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-rose-300 hover:border-rose-400/40 transition"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (barIsArmed()) setSelectedDates([]);
                }}
                aria-label="Auswahl aufheben"
                className="p-2 rounded-lg bg-well/80 border border-amber-200/15 text-muted hover:text-[#EDE8DF] hover:border-amber-200/35 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
              const Icon = cfg.icon;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleVoteAction(key)}
                  className={`py-2.5 px-1 rounded-lg border font-pixel text-[10px] sm:text-[11px] whitespace-nowrap flex items-center justify-center gap-1 transition active:translate-y-[1px] ${cfg.activeClass}`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{cfg.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {inspectedDayStats && (
        <ResultCard
          item={inspectedDayStats}
          isTop={false}
          isPerfect={inspectedDayStats.isPerfect}
        />
      )}
    </section>
  );
}
