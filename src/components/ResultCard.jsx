/*
 * Result for a single day: how many can make it, a progress bar,
 * the "Favorit" badge and each person's vote.
 * Used in the ranking and when a visitor taps a day in the calendar.
 */

import React from 'react';
import { ArrowUp, Trophy } from 'lucide-react';
import { STATUS_CONFIG } from '../constants/voting';

export default function ResultCard({ item, isTop, isPerfect, onJumpToDate }) {
  const denominator = item.activeVotersCount || item.totalParticipants || 1;
  const preferredPct = (item.preferred / denominator) * 100;
  const maybePct = (item.maybe / denominator) * 100;

  const availabilityLabel =
    item.silentCount > 0 && item.activeVotersCount > 0
      ? `${item.availableCount} von ${item.activeVotersCount} Abstimmenden verfügbar`
      : `${item.availableCount} von ${item.totalParticipants} verfügbar`;

  return (
    <div
      onClick={onJumpToDate}
      role={onJumpToDate ? 'button' : undefined}
      tabIndex={onJumpToDate ? 0 : undefined}
      onKeyDown={(e) => {
        if (onJumpToDate && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onJumpToDate();
        }
      }}
      className={`p-4 rounded-lg border backdrop-blur-md transition ${
        onJumpToDate
          ? 'group cursor-pointer hover:border-amber-400/50 focus-visible:outline-2 focus-visible:outline-indigo-300/70'
          : ''
      } ${
        isPerfect
          ? 'border-emerald-400/40 bg-emerald-950/25 shadow-[0_0_24px_rgba(52,211,153,0.08)]'
          : 'bg-[#171624]/75 border-amber-200/15'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-sm text-[#EDE8DF]">{item.label}</span>
            {isTop && (
              <span className="font-pixel text-[10px] uppercase px-2 py-0.5 rounded-md inline-flex items-center gap-1 bg-amber-500/15 text-amber-300 border border-amber-400/40">
                <Trophy className="w-3 h-3" />
                Favorit
              </span>
            )}
          </div>
          <p className="text-xs text-[#9E98B3] mt-1">
            {availabilityLabel}
            {item.preferred > 0 && ` · ${item.preferred}× bevorzugt`}
            {item.silentCount > 0 &&
              item.activeVotersCount > 0 &&
              ` · ${item.silentCount} ohne Stimme`}
          </p>
        </div>

        {item.unavailable > 0 && (
          <span className="font-pixel text-[10px] px-2 py-0.5 rounded-md bg-rose-400/15 text-rose-300 border border-rose-400/30">
            {item.unavailable} {item.unavailable === 1 ? 'Absage' : 'Absagen'}
          </span>
        )}
      </div>

      <div className="w-full h-2.5 rounded-sm bg-[#0D0C14] border border-amber-200/10 p-[1px] overflow-hidden flex gap-[1px] mt-3">
        <div
          style={{ width: `${preferredPct}%` }}
          className="bg-emerald-400/90 h-full transition-all duration-300"
        />
        <div
          style={{ width: `${maybePct}%` }}
          className="bg-yellow-400/80 h-full transition-all duration-300"
        />
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {item.details.map((person) => {
          const cfg = person.status ? STATUS_CONFIG[person.status] : null;
          return (
            <span
              key={person.id}
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                cfg
                  ? cfg.badgeClass
                  : 'bg-[#0D0C14]/70 text-[#6E6882] border border-amber-200/10'
              }`}
            >
              {person.name}
              {cfg && <span className="opacity-80">({cfg.short})</span>}
            </span>
          );
        })}
        {onJumpToDate && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-[#9E98B3] group-hover:text-amber-300 group-focus-visible:text-amber-300 transition">
            <ArrowUp className="w-3 h-3" />
            Im Kalender zeigen
          </span>
        )}
      </div>
    </div>
  );
}
