/*
 * The three vote options (preferred, maybe, unavailable) with their labels,
 * icons and colours. The keys must match the status values allowed in the database.
 */

import { Check, HelpCircle, X } from 'lucide-react';

export const STATUS_CONFIG = {
  preferred: {
    label: 'Bevorzugt',
    short: 'Bevorzugt',
    icon: Check,
    activeClass:
      'bg-emerald-400/90 text-slate-950 border-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(6,78,59,0.45),0_2px_10px_rgba(52,211,153,0.18)]',
    dayClass:
      'bg-emerald-400/20 border-emerald-400/55 text-emerald-200 shadow-[inset_0_0_12px_rgba(52,211,153,0.08)]',
    badgeClass:
      'bg-emerald-400/15 text-emerald-300 border border-emerald-400/30',
    dotClass: 'bg-emerald-400',
  },
  maybe: {
    label: 'Nicht bevorzugt',
    short: 'Nicht bev.',
    icon: HelpCircle,
    activeClass:
      'bg-yellow-400/90 text-slate-950 border-yellow-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(120,53,15,0.45),0_2px_10px_rgba(250,204,21,0.18)]',
    dayClass:
      'bg-yellow-400/20 border-yellow-400/55 text-yellow-200 shadow-[inset_0_0_12px_rgba(250,204,21,0.08)]',
    badgeClass:
      'bg-yellow-400/15 text-yellow-300 border border-yellow-400/30',
    dotClass: 'bg-yellow-400',
  },
  unavailable: {
    label: 'Kann nicht',
    short: 'Kann nicht',
    icon: X,
    activeClass:
      'bg-rose-400/90 text-slate-950 border-rose-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(136,19,55,0.45),0_2px_10px_rgba(251,113,133,0.18)]',
    dayClass:
      'bg-rose-400/20 border-rose-400/55 text-rose-200 shadow-[inset_0_0_12px_rgba(251,113,133,0.08)]',
    badgeClass:
      'bg-rose-400/15 text-rose-300 border border-rose-400/30',
    dotClass: 'bg-rose-400',
  },
};
