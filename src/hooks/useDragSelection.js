/*
 * Shared tap / drag selection for the month grid (days) and the day view (hours).
 * - Mouse: drag starts immediately. Touch: after a long press, so the page can still scroll.
 * - Tap without dragging calls onTap (default: toggle the item).
 * - Dragging adds the whole range between start and current item to the selection.
 * - Without a name (guests) a tap calls onGuestTap, but only if the finger did not move (scrolling).
 * Items are elements with a data-sel="<key>" attribute inside the element that gets gridRef.
 */

import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo } from 'react';

// Auf dem Handy startet Ziehen erst nach langem Drücken, damit Scrollen möglich bleibt
const LONG_PRESS_MS = 350;
// Bewegt sich der Finger vorher weiter als das, ist es ein Scrollen und keine Auswahl
const SCROLL_SLOP_PX = 10;
// So lange ignoriert die Aktionsleiste Klicks nach dem Loslassen: Sie springt beim Antippen
// unter den Finger, und der Klick derselben Berührung würde sonst gleich einen Button treffen.
// Gemessen ab dem Loslassen (nicht ab dem Erscheinen), damit Tastatur und schnelle Klicks gehen.
const BAR_ARM_MS = 400;
// Stärke des Vibrationsimpulses beim langen Drücken (nur Android)
const VIBRATE_MS = 30;

const toggle = (list, key, sort) =>
  list.includes(key) ? list.filter((k) => k !== key) : sort([...list, key]);

export default function useDragSelection({ enabled, getRange, sort, onTap, onGuestTap }) {
  const [selected, setSelected] = useState([]);
  const [preview, setPreview] = useState([]);
  const gridRef = useRef(null);
  const startRef = useRef(null);
  const currentRef = useRef(null);
  const previewRef = useRef([]);
  const draggedRef = useRef(false);
  const activeRef = useRef(false); // Ziehen läuft (Maus sofort, Touch nach langem Drücken)
  const pointerTypeRef = useRef('mouse');
  const pressStartRef = useRef({ x: 0, y: 0 });
  const timerRef = useRef(null);
  const lastReleaseRef = useRef(0);
  const guestPressRef = useRef(null);

  // Aktuelle Callbacks ohne neue Listener bei jedem Render
  const latest = useRef({ getRange, sort, onTap, onGuestTap });
  useLayoutEffect(() => {
    latest.current = { getRange, sort, onTap, onGuestTap };
  });

  const cancel = useCallback(() => {
    guestPressRef.current = null;
    clearTimeout(timerRef.current);
    startRef.current = null;
    currentRef.current = null;
    previewRef.current = [];
    draggedRef.current = false;
    activeRef.current = false;
    setPreview([]);
  }, []);

  const onItemPointerDown = (e, key) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pressStartRef.current = { x: e.clientX, y: e.clientY };

    if (!enabled) {
      // Erst beim Loslassen reagieren: Wischt der Finger vorher, ist es Scrollen
      guestPressRef.current = key;
      return;
    }

    clearTimeout(timerRef.current);
    startRef.current = key;
    currentRef.current = key;
    previewRef.current = [key];
    draggedRef.current = false;
    pointerTypeRef.current = e.pointerType;

    if (e.pointerType === 'touch') {
      activeRef.current = false;
      timerRef.current = setTimeout(() => {
        activeRef.current = true;
        setPreview([key]);
        navigator.vibrate?.(VIBRATE_MS);
      }, LONG_PRESS_MS);
    } else {
      activeRef.current = true;
      setPreview([key]);
    }
  };

  const onPointerMove = (e) => {
    const moved = Math.hypot(e.clientX - pressStartRef.current.x, e.clientY - pressStartRef.current.y);
    if (guestPressRef.current) {
      if (moved > SCROLL_SLOP_PX) guestPressRef.current = null;
      return;
    }
    if (!startRef.current) return;

    if (!activeRef.current) {
      if (moved > SCROLL_SLOP_PX) cancel();
      return;
    }

    const target = document.elementFromPoint(e.clientX, e.clientY);
    const item = target?.closest?.('[data-sel]');
    const key = item && gridRef.current?.contains(item) ? item.getAttribute('data-sel') : null;
    if (key && key !== currentRef.current) {
      draggedRef.current = true;
      currentRef.current = key;
      const range = latest.current.getRange(startRef.current, key);
      previewRef.current = range;
      setPreview(range);
    }
  };

  const finish = useCallback(() => {
    const guestKey = guestPressRef.current;
    if (guestKey !== null) {
      guestPressRef.current = null;
      latest.current.onGuestTap?.(guestKey);
      return;
    }
    if (!startRef.current) return;
    lastReleaseRef.current = performance.now();
    const startKey = startRef.current;
    const didDrag = draggedRef.current;
    const range = previewRef.current;
    cancel();

    const { sort: sortFn, onTap: tap } = latest.current;
    if (didDrag) {
      setSelected((prev) => sortFn(Array.from(new Set([...prev, ...range]))));
    } else if (tap) {
      tap(startKey);
    } else {
      setSelected((prev) => toggle(prev, startKey, sortFn));
    }
  }, [cancel]);

  // Globales Loslassen abfangen, damit Ziehen außerhalb des Rasters nicht hängenbleibt
  useEffect(() => {
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      clearTimeout(timerRef.current);
    };
  }, [finish, cancel]);

  // Während einer Auswahl (nach langem Drücken) darf der Finger die Seite nicht mitscrollen
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const block = (e) => {
      if (activeRef.current && startRef.current && e.cancelable) e.preventDefault();
    };
    grid.addEventListener('touchmove', block, { passive: false });
    return () => grid.removeEventListener('touchmove', block);
  });

  const toggleItem = useCallback(
    (key) => setSelected((prev) => toggle(prev, key, latest.current.sort)),
    []
  );

  const activeSet = useMemo(() => new Set([...selected, ...preview]), [selected, preview]);

  return {
    gridRef,
    selected,
    setSelected,
    toggleItem,
    activeSet,
    onItemPointerDown,
    gridProps: {
      ref: gridRef,
      onPointerMove,
      onContextMenu: (e) => {
        // Langes Drücken am Handy soll kein Kontextmenü öffnen
        if (pointerTypeRef.current === 'touch') e.preventDefault();
      },
      style: { touchAction: enabled ? 'pan-y pinch-zoom' : 'auto', WebkitTouchCallout: 'none' },
    },
    barIsArmed: () => performance.now() - lastReleaseRef.current > BAR_ARM_MS,
  };
}
