/*
 * Form for creating a new group: heading and fields (name, optional note, start month,
 * optional PIN) in one card.
 * Passes the values to App, which saves them.
 */
import React, { useState } from 'react';
import { Lock, AlertCircle } from 'lucide-react';
import { toMonthKey } from '../utils/dateHelpers';

// Eigene Auswahllisten, weil <input type="month"> nicht in jedem Browser funktioniert
const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1).padStart(2, '0'),
  label: new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(new Date(2000, i, 1)),
}));

const selectClass =
  'min-w-0 px-2.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-ink focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition';

export default function CreateSpaceForm({ surfaceClass, saving, createError, onCreateSpace }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pin, setPin] = useState('');
  const [startMonth, setStartMonth] = useState(() => toMonthKey(new Date()));

  const [year, month] = startMonth.split('-');
  const thisYear = new Date().getFullYear();
  const years = [0, 1, 2, 3].map((offset) => String(thisYear + offset));
  // Vergangene Monate im laufenden Jahr nicht anbieten
  const thisMonth = toMonthKey(new Date()).slice(5);
  const isPastMonth = (y, m) => y === String(thisYear) && m < thisMonth;

  const handleSubmit = (e) => {
    e.preventDefault();
    onCreateSpace({ title, description, pin, startMonth });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Überschrift und Felder in einer Karte: sie gehören zusammen */}
      <div className={`${surfaceClass} p-4 sm:p-5 rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.4)]`}>
        <h1 className="font-pixel text-xl sm:text-2xl text-ink tracking-tight">
          Neuen Space erstellen
        </h1>
        <p className="text-sm text-section mt-1.5 leading-relaxed">
          Link teilen, alle tragen ihre Tage ein – TimeSync findet den besten Termin.
        </p>

        <div className="border-t border-amber-200/10 mt-5 pt-5 space-y-4">
          <div>
            <label className="block type-field-label text-section mb-1.5">
              Space-Name *
            </label>
            <input
              type="text"
              required
              placeholder={`z. B. Sommerurlaub ${thisYear + 1}`}
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-ink placeholder:text-muted focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
            />
          </div>

          <div>
            <label className="block type-field-label text-section mb-1.5">
              Notiz (Optional)
            </label>
            <input
              type="text"
              placeholder="z. B. Hüttenwochenende"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-ink placeholder:text-muted focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block type-field-label text-section mb-1.5">
                Startmonat
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Startmonat"
                  value={month}
                  onChange={(e) => setStartMonth(`${year}-${e.target.value}`)}
                  className={`flex-1 ${selectClass}`}
                >
                  {MONTHS.map((m) => (
                    <option key={m.value} value={m.value} disabled={isPastMonth(year, m.value)}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Startjahr"
                  value={year}
                  onChange={(e) => {
                    const nextYear = e.target.value;
                    // Beim Wechsel ins laufende Jahr nicht in einem vergangenen Monat landen
                    setStartMonth(`${nextYear}-${isPastMonth(nextYear, month) ? thisMonth : month}`);
                  }}
                  className={selectClass}
                >
                  {years.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block type-field-label text-section mb-1.5">
                Space-PIN (Optional)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted absolute left-3.5 top-3" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Kein PIN"
                  aria-describedby="pin-help"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-well/80 border border-amber-200/15 text-ink placeholder:text-muted focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition"
                />
              </div>
              <p id="pin-help" className="text-xs text-section mt-1.5 leading-snug">
                Leer lassen = jeder mit dem Link kann beitreten.
              </p>
            </div>
          </div>
        </div>
      </div>

      {createError && (
        <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-400/30 rounded-lg px-3 py-2 flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" /> {createError}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="w-full py-3.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-on-accent type-heading border border-amber-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_18px_rgba(245,158,11,0.25)] transition active:translate-y-[1px]"
      >
        {saving ? 'Erstelle Space...' : 'Space erstellen & Kalender öffnen'}
      </button>
    </form>
  );
}
