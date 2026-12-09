/*
 * Collapsible "Meine Tage" box: your own votes with a count per status.
 * Clicking a day jumps the calendar to its month. Hidden if you haven't voted.
 */

import React, { useState, useMemo } from 'react';
import { ChevronDown, ChevronUp, CalendarCheck } from 'lucide-react';
import { STATUS_CONFIG } from '../constants/voting';
import { formatDateShort, formatDateFull } from '../utils/dateHelpers';

export default function MyDaysSummary({ surfaceClass, myVotedDays, onJumpToDate }) {
  const [expanded, setExpanded] = useState(false);

  const counts = useMemo(() => {
    const summary = { preferred: 0, maybe: 0, unavailable: 0 };
    myVotedDays.forEach((entry) => {
      if (summary[entry.status] !== undefined) {
        summary[entry.status]++;
      }
    });
    return summary;
  }, [myVotedDays]);

  if (myVotedDays.length === 0) return null;

  return (
    <div className={`${surfaceClass} rounded-lg px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.3)]`}>
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <CalendarCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-pixel text-[11px] text-[#EDE8DF] truncate">
            Meine Tage ({myVotedDays.length})
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 text-[11px] text-[#9E98B3]">
            {counts.preferred > 0 && (
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span className="w-2 h-2 rounded-xs bg-emerald-400" />
                {counts.preferred}
              </span>
            )}
            {counts.maybe > 0 && (
              <span className="inline-flex items-center gap-1 text-yellow-300">
                <span className="w-2 h-2 rounded-xs bg-yellow-400" />
                {counts.maybe}
              </span>
            )}
            {counts.unavailable > 0 && (
              <span className="inline-flex items-center gap-1 text-rose-300">
                <span className="w-2 h-2 rounded-xs bg-rose-400" />
                {counts.unavailable}
              </span>
            )}
          </div>

          {expanded ? (
            <ChevronUp className="w-4 h-4 text-[#9E98B3]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#9E98B3]" />
          )}
        </div>
      </button>

      {expanded && (
        <div className="mt-2.5 pt-2.5 border-t border-amber-200/10 flex flex-wrap gap-1.5">
          {myVotedDays.map(({ iso, status }) => {
            const cfg = STATUS_CONFIG[status];
            if (!cfg) return null;
            const Icon = cfg.icon;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => onJumpToDate(iso)}
                title={`${formatDateFull(iso)} (${cfg.label}) – zum Monat springen`}
                className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-md transition hover:brightness-110 active:translate-y-[1px] ${cfg.badgeClass}`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{formatDateShort(iso)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
