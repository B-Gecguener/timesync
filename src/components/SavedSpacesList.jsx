/*
 * "Deine Spaces" on the start page: the spaces this browser has opened, newest
 * first. The pencil switches to edit mode, where entries can be removed (with
 * undo) or the whole list cleared.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Check, X, Lock, Trash2 } from 'lucide-react';
import { readSavedName } from '../utils/storage';
import {
  removeSavedSpace,
  restoreSavedSpace,
  clearSavedSpaces,
  fallbackTitle,
  formatLastOpened,
} from '../utils/savedSpaces';

// So viele Einträge sind sichtbar, bevor "Alle anzeigen" erscheint
const VISIBLE_COUNT = 4;
// So lange kann man das Entfernen rückgängig machen
const UNDO_MS = 6000;

const iconButtonClass =
  'w-10 h-10 shrink-0 flex items-center justify-center rounded-lg bg-well/70 border transition active:translate-y-[1px]';

function SpaceMeta({ space }) {
  if (space.expired) {
    return <span className="text-xs text-faint">Abgelaufen – 90 Tage inaktiv</span>;
  }
  const name = readSavedName(space.slug);
  const when = formatLastOpened(space.lastOpened);
  return (
    <span className="text-xs text-muted truncate">
      {name ? <span className="text-indigo-200">als {name}</span> : 'nicht angemeldet'}
      {when && ` · ${when}`}
    </span>
  );
}

function SpaceTitle({ space }) {
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <span className={`truncate text-[15px] font-medium ${space.expired ? 'text-faint' : 'text-ink'}`}>
        {space.title || fallbackTitle(space.slug)}
      </span>
      {space.hasPin && <Lock className="w-3 h-3 shrink-0 text-muted" aria-label="Mit PIN" />}
    </span>
  );
}

export default function SavedSpacesList({ spaces, surfaceClass, onOpenSpace }) {
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [undo, setUndo] = useState(null); // { removed, title }
  const undoTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(undoTimerRef.current), []);

  const visible = showAll ? spaces : spaces.slice(0, VISIBLE_COUNT);
  const hiddenCount = spaces.length - visible.length;

  const handleRemove = (space) => {
    const removed = removeSavedSpace(space.slug);
    if (!removed) return;
    clearTimeout(undoTimerRef.current);
    setUndo({ removed, title: space.title || fallbackTitle(space.slug) });
    undoTimerRef.current = setTimeout(() => setUndo(null), UNDO_MS);
  };

  const handleUndo = () => {
    if (!undo) return;
    restoreSavedSpace(undo.removed);
    clearTimeout(undoTimerRef.current);
    setUndo(null);
  };

  const handleClearAll = () => {
    if (!window.confirm('Ganze Liste löschen? Du wirst in diesen Spaces in diesem Browser abgemeldet.')) return;
    clearSavedSpaces();
    setUndo(null);
    setEditing(false);
  };

  // Ohne Einträge (auch nach dem Löschen) verschwindet der ganze Abschnitt,
  // außer es läuft gerade noch "Rückgängig"
  if (spaces.length === 0 && !undo) return null;

  return (
    <section
      className={`${surfaceClass} p-4 rounded-lg shadow-[0_12px_36px_rgba(0,0,0,0.4)] space-y-3`}
      aria-labelledby="saved-spaces-heading"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="saved-spaces-heading" className="type-heading text-ink">
          Deine Spaces
        </h2>
        {spaces.length > 0 && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-label={editing ? 'Fertig' : 'Liste bearbeiten'}
            title={editing ? 'Fertig' : 'Bearbeiten'}
            className={`${iconButtonClass} ${
              editing
                ? 'border-amber-400/45 text-amber-300 hover:border-amber-400/70'
                : 'border-amber-200/15 text-muted hover:text-ink hover:border-amber-400/40'
            }`}
          >
            {editing ? <Check className="w-5 h-5" /> : <Pencil className="w-4 h-4" />}
          </button>
        )}
      </div>

      <ul className="space-y-2">
        {visible.map((space) => (
          <li key={space.slug}>
            {editing ? (
              <div className="flex items-center gap-3 pl-3.5 pr-1 py-1.5 rounded-lg bg-well/80 border border-amber-200/10">
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <SpaceTitle space={space} />
                  <SpaceMeta space={space} />
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(space)}
                  aria-label={`${space.title || fallbackTitle(space.slug)} aus Liste entfernen`}
                  className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-well-hover transition"
                >
                  <X className="w-[18px] h-[18px]" />
                </button>
              </div>
            ) : (
              <a
                href={`?space=${encodeURIComponent(space.slug)}`}
                onClick={(e) => {
                  // Neuer Tab (Strg/Cmd-Klick, Mittelklick) wie bei normalen Links
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                  e.preventDefault();
                  onOpenSpace(space.slug);
                }}
                className="flex flex-col gap-1 px-3.5 py-3 rounded-lg bg-well/80 border border-amber-200/10 hover:border-amber-400/40 hover:bg-well-hover transition"
              >
                <SpaceTitle space={space} />
                <SpaceMeta space={space} />
              </a>
            )}
          </li>
        ))}
      </ul>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="block mx-auto h-11 px-3 type-label text-muted hover:text-amber-300 transition"
        >
          Alle anzeigen ({spaces.length})
        </button>
      )}

      {editing && spaces.length > 0 && (
        <div className="pt-1 space-y-1">
          <button
            type="button"
            onClick={handleClearAll}
            className="h-11 inline-flex items-center gap-2 type-label text-rose-300 hover:text-rose-200 transition"
          >
            <Trash2 className="w-3.5 h-3.5" /> Ganze Liste löschen
          </button>
          <p className="text-[11px] leading-relaxed text-faint">
            Diese Liste ist nur in diesem Browser gespeichert. Entfernen löscht keine Spaces und keine Stimmen.
          </p>
        </div>
      )}

      {undo && (
        <div
          role="status"
          className="flex items-center gap-2 pl-3.5 pr-1 py-1 rounded-lg bg-chip border border-amber-200/15 text-[13px]"
        >
          <span className="flex-1 min-w-0 py-2 break-words">„{undo.title}“ entfernt</span>
          <button
            type="button"
            onClick={handleUndo}
            className="h-11 px-3 type-label text-amber-300 hover:text-amber-200 transition"
          >
            Rückgängig
          </button>
        </div>
      )}
    </section>
  );
}
