/*
 * Result for one time slot of a day: date and time in one line, how many can come,
 * a chip (with their available hours) for each person who can make the whole slot,
 * and one line for everyone else (can't / only partly / no answer yet).
 * The favourite gets the same trophy as in the calendar (phone: on the card's top-right corner, desktop: before the date) and a faint amber border; several
 * equally good dates all get it, marked "Gleichstand".
 * Used in the ranking list.
 */

import React from 'react';
import { Trophy } from 'lucide-react';
import { STATUS_CONFIG } from '../constants/voting';

export default function ResultCard({ item, isTop, isTie = false, isPerfect, onJumpToDate }) {
  // Immer die ganze Gruppe zählen; wer noch fehlt, steht unten unter "Keine Angabe"
  const availabilityLabel = `${item.availableCount} von ${item.totalParticipants}`;
  const showTie = isTop && isTie;

  const available = item.details.filter((p) => p.status === 'preferred' || p.status === 'maybe');
  const namesWith = (test) => item.details.filter(test).map((p) => p.name).join(', ');
  const others = [
    { key: 'unavailable', label: 'Kann nicht', names: namesWith((p) => p.status === 'unavailable'), className: 'text-rose-300' },
    { key: 'partial', label: 'Teilweise', names: namesWith((p) => p.status === 'partial'), className: '' },
    { key: 'none', label: 'Keine Angabe', names: namesWith((p) => !p.status), className: '' },
  ].filter((group) => group.names);

  return (
    <div
      onClick={onJumpToDate}
      role={onJumpToDate ? 'button' : undefined}
      title={onJumpToDate ? 'Tag im Kalender öffnen' : undefined}
      tabIndex={onJumpToDate ? 0 : undefined}
      onKeyDown={(e) => {
        if (onJumpToDate && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onJumpToDate();
        }
      }}
      className={`relative px-4 py-3.5 rounded-lg border backdrop-blur-md transition space-y-2.5 ${
        onJumpToDate ? 'cursor-pointer hover:border-amber-400/60' : ''
      } ${
        isPerfect
          ? 'border-emerald-400/40 bg-emerald-950/25 shadow-[0_0_24px_rgba(52,211,153,0.08)]'
          : isTop
            ? 'bg-surface/75 border-amber-400/45'
            : 'bg-surface/75 border-amber-200/15'
      }`}
    >
      {/* Favorit am Handy: Pokal an der oberen rechten Ecke, wie im Kalender. So bleibt das Datum
          links bündig und rückt nicht an die Anzahl heran. Am Desktop steht er vor dem Datum. */}
      {isTop && (
        <span
          title={isTie ? 'Favorit (Gleichstand)' : 'Favorit'}
          className="sm:hidden absolute -top-2 -right-2 z-10 w-5 h-5 rounded-full bg-amber-400 text-on-accent inline-flex items-center justify-center shadow-[0_1px_4px_rgba(0,0,0,0.5)]"
        >
          <Trophy className="w-3 h-3" aria-hidden="true" />
          <span className="sr-only">Favorit:</span>
        </span>
      )}
      {/* Die Anzahl steht immer rechts neben dem Datum. "Gleichstand" steht am Handy in einer
          eigenen Zeile darunter (sonst wäre die Zeile zu lang), am Desktop direkt vor der Anzahl. */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 inline-flex items-center gap-2 font-bold text-sm text-ink">
            {isTop && (
              <span
                title={isTie ? 'Favorit (Gleichstand)' : 'Favorit'}
                className="hidden sm:inline-flex shrink-0 w-5 h-5 rounded-full bg-amber-400 text-on-accent items-center justify-center shadow-[0_1px_4px_rgba(0,0,0,0.5)]"
              >
                <Trophy className="w-3 h-3" aria-hidden="true" />
              </span>
            )}
            <span className={isPerfect ? 'text-emerald-100' : ''}>
              <span className="whitespace-nowrap">{item.label}</span> ·{' '}
              <span className="whitespace-nowrap">{item.timeLabel}</span>
            </span>
          </span>
          <span
            className={`shrink-0 text-xs tabular-nums whitespace-nowrap ${
              isPerfect || item.isAllSoFar ? 'text-emerald-200' : 'text-muted'
            }`}
          >
            {showTie && <span className="hidden sm:inline text-amber-300">Gleichstand · </span>}
            {availabilityLabel}
          </span>
        </div>
        {showTie && <p className="sm:hidden text-xs text-amber-300">Gleichstand</p>}
      </div>

      {/* Nur wer im ganzen Zeitfenster kann, mit seinen Stunden an diesem Tag */}
      <div className="flex flex-wrap gap-1.5">
        {available.map((person) => {
          const cfg = STATUS_CONFIG[person.status];
          const Icon = cfg.icon;
          return (
            <span
              key={person.id}
              title={cfg.label}
              className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-md ${cfg.badgeClass}`}
            >
              <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="sr-only">{cfg.label}:</span>
              {person.name}
              {person.hoursText && <span className="opacity-80 tabular-nums">{person.hoursText}</span>}
            </span>
          );
        })}
      </div>

      {/* Alle anderen in einer ruhigen Zeile statt grauer Chips */}
      {others.length > 0 && (
        <p className="text-xs text-muted leading-relaxed">
          {others.map((group, i) => (
            <React.Fragment key={group.key}>
              {i > 0 && ' · '}
              <span className={group.className}>
                {group.label}: {group.names}
              </span>
            </React.Fragment>
          ))}
        </p>
      )}
    </div>
  );
}
