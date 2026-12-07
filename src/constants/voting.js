import { Check, HelpCircle, X } from 'lucide-react';

// Demo-Space, falls die Startseite ohne ?space= Parameter geöffnet wird
export const DEMO_SPACE = {
  id: 'demo-space',
  isDemo: true,
  slug: 'brettspiel-crew-demo',
  title: '🎲 Brettspiel-Crew (Demo)',
  description: 'Erstelle oben "+ Neuer Space", um einen teilbaren Gruppen-Link zu generieren',
  pin: '',
  startMonth: '2026-12',
  participants: [
    { id: 'p1', name: 'Lukas' },
    { id: 'p2', name: 'Maya' },
    { id: 'p3', name: 'Jonas' },
  ],
  votes: {
    '2026-12-18_p1': 'preferred',
    '2026-12-18_p2': 'preferred',
    '2026-12-18_p3': 'maybe',
    '2026-12-19_p1': 'preferred',
    '2026-12-19_p2': 'unavailable',
    '2026-12-19_p3': 'preferred',
    '2026-12-20_p1': 'maybe',
    '2026-12-20_p2': 'preferred',
    '2026-12-20_p3': 'preferred',
  },
};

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
      'bg-amber-400/90 text-slate-950 border-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(120,53,15,0.45),0_2px_10px_rgba(251,191,36,0.18)]',
    dayClass:
      'bg-amber-400/20 border-amber-400/55 text-amber-200 shadow-[inset_0_0_12px_rgba(251,191,36,0.08)]',
    badgeClass:
      'bg-amber-400/15 text-amber-300 border border-amber-400/30',
    dotClass: 'bg-amber-400',
  },
  unavailable: {
    label: 'Nicht kann',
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
