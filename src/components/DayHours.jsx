/*
 * One day as a list of hours (08:00–24:00, 1-hour steps).
 * - With a name: tap or drag hours (touch: long press), then set Bevorzugt / Notfalls / Kann nicht
 * - Quick buttons select the whole day, daytime or evening
 * - Each row shows how the whole group voted for that hour
 * - Below: the best time slot of this day, as one compact line
 * Visitors without a name see the same view read-only.
 */

import React, { useMemo, useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Trash2, X, Trophy } from 'lucide-react';
import { STATUS_CONFIG } from '../constants/voting';
import { HOURS, HOUR_PRESETS, formatHour, formatPresetHours, describeHours } from '../constants/hours';
import { formatDateCompact } from '../utils/dateHelpers';
import useDragSelection from '../hooks/useDragSelection';
import VoteButtons from './VoteButtons';

const sortHours = (list) => [...list].sort((a, b) => Number(a) - Number(b));
const hourRange = (a, b) => {
  const [from, to] = [Number(a), Number(b)].sort((x, y) => x - y);
  return HOURS.filter((h) => h >= from && h <= to).map(String);
};

export default function DayHours({
  iso,
  currentUser,
  dayVotes,
  activeCount,
  groupSize,
  dayResult,
  isFavorite,
  highlight,
  onBack,
  onShiftDay,
  onApplyVote,
}) {
  const myHours = currentUser ? dayVotes[currentUser.id] || {} : {};
  const [flash, setFlash] = useState(null);

  const selection = useDragSelection({
    enabled: Boolean(currentUser),
    getRange: hourRange,
    sort: sortHours,
  });
  const { selected, setSelected, activeSet, gridProps, gridRef, barIsArmed } = selection;

  // Aus der Ergebnisliste angesprungenes Zeitfenster kurz hervorheben
  useEffect(() => {
    if (!highlight || highlight.iso !== iso || highlight.start == null) return;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Das ganze Zeitfenster in die Mitte des sichtbaren Bereichs (unter dem Kopf) holen.
    // Zwei Frames warten: Erst dann ist die Ergebnisliste ausgeblendet und das Layout fertig.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const first = gridRef.current?.querySelector(`[data-sel="${highlight.start}"]`);
        const last = gridRef.current?.querySelector(`[data-sel="${highlight.end - 1}"]`) || first;
        if (!first) return;
        const header = document.querySelector('header');
        const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
        const top = first.getBoundingClientRect().top;
        const bottom = last.getBoundingClientRect().bottom;
        const visible = window.innerHeight - headerBottom;
        // Passt das Fenster nicht ganz auf den Bildschirm, steht sein Anfang oben
        const offset =
          bottom - top > visible - 32
            ? top - headerBottom - 16
            : (top + bottom) / 2 - (headerBottom + visible / 2);
        window.scrollTo({ top: window.scrollY + offset, behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });

    setFlash(highlight);
    const timer = setTimeout(() => setFlash(null), 1800);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [highlight, iso, gridRef]);

  // Stimmen der Gruppe pro Stunde
  const groupByHour = useMemo(() => {
    const map = {};
    HOURS.forEach((h) => {
      map[h] = { preferred: 0, maybe: 0, unavailable: 0 };
    });
    Object.values(dayVotes).forEach((hourMap) => {
      Object.entries(hourMap).forEach(([h, status]) => {
        if (map[h]) map[h][status] += 1;
      });
    });
    return map;
  }, [dayVotes]);

  const selectedHours = selected.map(Number);
  const hasExistingVotes = selectedHours.some((h) => myHours[h]);

  const apply = (status) => {
    if (selectedHours.length === 0 || !barIsArmed()) return;
    setSelected([]);
    onApplyVote([iso], selectedHours, status);
  };

  // Wie auf den Karten: immer die ganze Gruppe zählen, nicht nur, wer schon abgestimmt hat
  const total = groupSize ?? activeCount;
  const denominator = Math.max(total, 1);

  // Zusammenhängende Stunden mit gleichem Status werden ein Block; der Text steht nur
  // in der ersten Stunde, z. B. "Bevorzugt · 14–24" (Gleiches für die eigene Auswahl)
  const runEnd = (hour, same) => {
    let end = hour + 1;
    while (end < HOURS[HOURS.length - 1] + 1 && same(end)) end += 1;
    return end;
  };

  return (
    <div className="space-y-3.5">
      {/* Eine Zeile: zurück zum Monat, Datum, vorheriger/nächster Tag. Alle Knöpfe 36 px hoch */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück zur Monatsansicht"
          className="shrink-0 h-9 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-well/70 border border-amber-200/15 type-label text-ink hover:border-amber-400/40 hover:text-amber-300 transition"
        >
          <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> Monat
        </button>
        <h3 className="flex-1 min-w-0 font-pixel text-xs sm:text-sm text-ink text-center truncate">
          {formatDateCompact(iso)}
        </h3>
        <div className="shrink-0 inline-flex rounded-lg bg-well/70 border border-amber-200/15 overflow-hidden divide-x divide-amber-200/10">
          <button
            type="button"
            aria-label="Vorheriger Tag"
            onClick={() => onShiftDay(-1)}
            className="w-9 h-9 inline-flex items-center justify-center text-ink hover:bg-well-hover/80 hover:text-amber-300 transition"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Nächster Tag"
            onClick={() => onShiftDay(1)}
            className="w-9 h-9 inline-flex items-center justify-center text-ink hover:bg-well-hover/80 hover:text-amber-300 transition"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {currentUser ? (
        // Schnellauswahl als eine Leiste mit Uhrzeiten, wie in der Leiste für mehrere Tage
        <div
          role="group"
          aria-label="Schnellauswahl"
          className="grid grid-cols-3 rounded-lg border border-amber-200/15 bg-well/75 overflow-hidden divide-x divide-amber-200/10"
        >
          {HOUR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setSelected(preset.hours.map(String))}
              className="py-1.5 flex flex-col items-center gap-0.5 hover:bg-well-hover/80 group transition"
            >
              <span className="type-label text-ink group-hover:text-amber-300">{preset.label}</span>
              <span className="text-[10px] text-muted">{formatPresetHours(preset)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted leading-snug">
          So hat die Gruppe abgestimmt. Eigene Zeiten kannst du eintragen, sobald du deinen Namen eingegeben hast.
        </p>
      )}

      <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_5.5rem] gap-x-2 px-0.5 text-[11px] text-muted">
        <span>Zeit</span>
        <span>{currentUser ? 'Du' : ''}</span>
        <span className="text-right">Gruppe</span>
      </div>

      <div {...gridProps} className="space-y-1">
        {HOURS.map((hour) => {
          const key = String(hour);
          const mine = myHours[hour];
          const cfg = mine ? STATUS_CONFIG[mine] : null;
          const isSelected = activeSet.has(key);
          const group = groupByHour[hour];
          const available = group.preferred + group.maybe;
          const isFlashing = flash && hour >= flash.start && hour < flash.end;

          const prevSelected = activeSet.has(String(hour - 1));
          const nextSelected = activeSet.has(String(hour + 1));
          // Mit der Stunde davor / danach zu einem Block verbinden (nicht bei Auswahl)
          const joinsPrev = Boolean(mine) && !isSelected && !prevSelected && myHours[hour - 1] === mine;
          const joinsNext = Boolean(mine) && !isSelected && !nextSelected && myHours[hour + 1] === mine;
          let label = '';
          if (isSelected && !prevSelected) {
            const end = runEnd(hour, (h) => activeSet.has(String(h)));
            label = end - hour > 1 ? `ausgewählt · ${hour}–${end}` : 'ausgewählt';
          } else if (cfg && !isSelected && !joinsPrev) {
            const end = runEnd(hour, (h) => myHours[h] === mine && !activeSet.has(String(h)));
            label = `${cfg.label} · ${hour}–${end}`;
          }
          return (
            <div key={hour} className="grid grid-cols-[3.25rem_minmax(0,1fr)_5.5rem] gap-x-2 items-center">
              <span className="text-xs text-muted tabular-nums">{formatHour(hour)}</span>
              {currentUser ? (
                <button
                  type="button"
                  data-sel={key}
                  aria-pressed={isSelected}
                  aria-label={`${formatHour(hour)} bis ${formatHour(hour + 1)}${cfg ? `: ${cfg.label}` : ''}`}
                  onPointerDown={(e) => selection.onItemPointerDown(e, key)}
                  onKeyDown={(e) => {
                    if (e.key === ' ' || e.key === 'Enter') {
                      e.preventDefault();
                      selection.toggleItem(key);
                    }
                  }}
                  className={`rounded-md border px-2.5 text-left text-[11px] truncate transition ${
                    joinsPrev ? 'h-9 -mt-1 rounded-t-none border-t-transparent' : 'h-8'
                  } ${joinsNext ? 'rounded-b-none border-b-transparent' : ''} ${joinsPrev || joinsNext ? 'shadow-none' : ''} ${
                    cfg ? cfg.dayClass : 'bg-well/65 border-amber-200/10 text-faint hover:bg-well-hover/80'
                  } ${isSelected ? 'ring-2 ring-indigo-300/75 bg-indigo-300/10 text-indigo-100' : ''} ${
                    isFlashing ? 'day-flash' : ''
                  }`}
                >
                  {label}
                </button>
              ) : (
                <div
                  data-sel={key}
                  className={`h-8 rounded-md border border-amber-200/10 bg-well/50 px-2 flex items-center text-[11px] text-muted ${
                    isFlashing ? 'day-flash' : ''
                  }`}
                >
                  {available > 0 ? `${available} ${available === 1 ? 'kann' : 'können'}` : ''}
                </div>
              )}
              {/* Noch keine Stimme für diese Stunde: ein ruhiger Strich statt "0/2" */}
              {available + group.unavailable === 0 ? (
                <span className="text-right text-[11px] text-faint" aria-label="Noch keine Stimmen">
                  –
                </span>
              ) : (
                <div className="flex items-center justify-end gap-1.5" title={`${available} von ${total} können`}>
                  <div className="w-12 h-2 rounded-sm bg-well border border-amber-200/10 overflow-hidden flex">
                    <span style={{ width: `${(group.preferred / denominator) * 100}%` }} className="bg-emerald-400/90" />
                    <span style={{ width: `${(group.maybe / denominator) * 100}%` }} className="bg-yellow-400/80" />
                    <span style={{ width: `${(group.unavailable / denominator) * 100}%` }} className="bg-rose-400/70" />
                  </div>
                  <span className="w-7 text-right text-[11px] text-muted tabular-nums">
                    {`${available}/${total}`}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {currentUser && selectedHours.length > 0 && (
        <div className="sticky bottom-3 z-20 bg-bar/95 backdrop-blur-md p-3 rounded-lg border border-amber-400/60 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_20px_rgba(245,158,11,0.12)] space-y-2.5">
          {/* Eine Zeile: Auswahl links, Löschen/Schließen rechts (Überschrift nur für Screenreader) */}
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 font-bold text-sm text-ink leading-snug">
              <span className="sr-only">Ausgewählte Zeit: </span>
              {describeHours(selectedHours)}
            </p>
            <div className="flex items-center gap-1">
              {hasExistingVotes && (
                <button
                  type="button"
                  onClick={() => apply(null)}
                  title="Ausgewählte Stunden löschen"
                  aria-label="Ausgewählte Stunden löschen"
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
          <VoteButtons onVote={apply} />
        </div>
      )}

      {/* Bestes Zeitfenster des Tages: eine kurze Zeile statt einer ganzen Karte */}
      <div className="pt-3 border-t border-amber-200/10 space-y-2">
        <p className="text-[11px] text-muted">Bestes Zeitfenster an diesem Tag</p>
        {dayResult ? (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-400/40 bg-emerald-950/30 text-xs">
            <span className="inline-flex items-center gap-2 min-w-0">
              {isFavorite && (
                <span
                  title="Favorit"
                  className="shrink-0 w-[18px] h-[18px] rounded-full bg-amber-400 text-on-accent inline-flex items-center justify-center"
                >
                  <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                  <span className="sr-only">Favorit:</span>
                </span>
              )}
              <strong className="text-emerald-200">{dayResult.timeLabel}</strong>
            </span>
            <span className="shrink-0 text-emerald-200 tabular-nums">
              {dayResult.availableCount} von {total}
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-muted">An diesem Tag kann noch niemand.</p>
        )}
      </div>
    </div>
  );
}
