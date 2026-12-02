import type { WidgetConfig } from '@/types/studio';

export const GRID_COLS = 12;
export const ROW_PITCH_PX = 40; // 2 dots on the 20px dot grid = 40px vertical step
export const CARD_INSET_PX = 7; // 14px crisp gap between magnetized cards

export interface GridBox {
  x: number; // 0..11
  y: number; // 0..N
  w: number; // 2..12
  h: number; // 3..20
}

export function boxesOverlap(a: GridBox, b: GridBox): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

/**
 * Ensures every widget in a view has valid, non-overlapping 2D (gridX, gridY, gridW, gridH) coordinates.
 */
export function normalizeWidgetsGrid(widgets: WidgetConfig[]): WidgetConfig[] {
  const placed: GridBox[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowMaxH = 0;

  return widgets.map((w) => {
    const gw = Math.min(GRID_COLS, Math.max(2, Math.round(w.gridW ?? w.span ?? 6)));
    const defaultRows = w.vizType === 'kpi' ? 4 : Math.round((w.height || 320) / ROW_PITCH_PX);
    const gh = Math.min(20, Math.max(3, Math.round(w.gridH ?? defaultRows)));

    if (
      w.gridX !== undefined &&
      w.gridY !== undefined &&
      Number.isFinite(w.gridX) &&
      Number.isFinite(w.gridY)
    ) {
      const clampedX = Math.max(0, Math.min(GRID_COLS - gw, Math.round(w.gridX)));
      let candY = Math.max(0, Math.round(w.gridY));
      while (placed.some((p) => boxesOverlap(p, { x: clampedX, y: candY, w: gw, h: gh }))) {
        candY++;
      }
      const box = { x: clampedX, y: candY, w: gw, h: gh };
      placed.push(box);
      return {
        ...w,
        span: gw,
        height: gh * ROW_PITCH_PX,
        gridX: box.x,
        gridY: box.y,
        gridW: box.w,
        gridH: box.h,
      };
    }

    if (cursorX + gw > GRID_COLS) {
      cursorX = 0;
      cursorY += rowMaxH;
      rowMaxH = 0;
    }

    let candY = cursorY;
    while (placed.some((p) => boxesOverlap(p, { x: cursorX, y: candY, w: gw, h: gh }))) {
      candY++;
    }

    const box = { x: cursorX, y: candY, w: gw, h: gh };
    placed.push(box);

    cursorX += gw;
    rowMaxH = Math.max(rowMaxH, gh);

    return {
      ...w,
      span: gw,
      height: gh * ROW_PITCH_PX,
      gridX: box.x,
      gridY: box.y,
      gridW: box.w,
      gridH: box.h,
    };
  });
}

/**
 * Finds the nearest available non-overlapping grid slot `(x, y)` around `(desiredX, desiredY)`
 * for a block of size `(w, h)`, or resolves layout by pushing lower colliding blocks down smoothly.
 */
export function resolveMagneticPlacement(
  widgets: WidgetConfig[],
  activeId: string,
  targetBox: GridBox
): { snappedBox: GridBox; resolvedWidgets: WidgetConfig[] } {
  const clampedW = Math.min(GRID_COLS, Math.max(2, Math.round(targetBox.w)));
  const clampedH = Math.min(20, Math.max(3, Math.round(targetBox.h)));
  const clampedX = Math.max(0, Math.min(GRID_COLS - clampedW, Math.round(targetBox.x)));
  const clampedY = Math.max(0, Math.round(targetBox.y));

  const others = widgets
    .filter((w) => w.id !== activeId)
    .map((w) => ({
      id: w.id,
      x: w.gridX ?? 0,
      y: w.gridY ?? 0,
      w: w.gridW ?? w.span ?? 6,
      h: w.gridH ?? 8,
    }));

  // First check if a nearby open slot within 2 cells exists on the same/adjacent row so it "flies to the next available place"
  let bestFree: { x: number; y: number; dist: number } | null = null;
  for (let dy = -2; dy <= 3; dy++) {
    const cy = clampedY + dy;
    if (cy < 0) continue;
    for (let cx = 0; cx <= GRID_COLS - clampedW; cx++) {
      const cand: GridBox = { x: cx, y: cy, w: clampedW, h: clampedH };
      const collides = others.some((o) => boxesOverlap(cand, o));
      if (!collides) {
        const dist = Math.hypot(cx - clampedX, (cy - clampedY) * 1.15);
        if (dist <= 3.2 && (!bestFree || dist < bestFree.dist)) {
          bestFree = { x: cx, y: cy, dist };
        }
      }
    }
  }

  const finalActive: GridBox = bestFree
    ? { x: bestFree.x, y: bestFree.y, w: clampedW, h: clampedH }
    : { x: clampedX, y: clampedY, w: clampedW, h: clampedH };

  // Resolve any remaining vertical collisions by pushing overlapping neighbors downward smoothly
  const placedMap = new Map<string, GridBox>();
  placedMap.set(activeId, finalActive);

  const sortedOthers = [...others].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const item of sortedOthers) {
    let ny = item.y;
    while (
      Array.from(placedMap.values()).some((p) =>
        boxesOverlap(p, { x: item.x, y: ny, w: item.w, h: item.h })
      )
    ) {
      ny++;
    }
    placedMap.set(item.id, { x: item.x, y: ny, w: item.w, h: item.h });
  }

  const resolvedWidgets = widgets.map((w) => {
    const b = placedMap.get(w.id)!;
    return {
      ...w,
      span: b.w,
      height: b.h * ROW_PITCH_PX,
      gridX: b.x,
      gridY: b.y,
      gridW: b.w,
      gridH: b.h,
    };
  });

  return { snappedBox: finalActive, resolvedWidgets };
}
