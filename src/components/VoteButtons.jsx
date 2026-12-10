/*
 * The three vote buttons (Bevorzugt / Notfalls / Kann nicht) of the action bars.
 */

import React from 'react';
import { STATUS_CONFIG } from '../constants/voting';

// Am Handy steht das Symbol über dem Text, damit die Beschriftung in den schmalen Knopf passt
export default function VoteButtons({ onVote }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
        const Icon = cfg.icon;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onVote(key)}
            className={`min-w-0 py-1.5 sm:py-2 px-1 rounded-lg border type-label flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1 transition active:translate-y-[1px] ${cfg.activeClass}`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="text-center break-words">{cfg.label}</span>
          </button>
        );
      })}
    </div>
  );
}
