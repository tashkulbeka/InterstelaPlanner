import type { WidgetConfig } from '@/types/studio';

export const GRID_COLS = 12;
export const ROW_PITCH_PX = 40; // 2 dots on the 20px dot grid = 40px vertical step
export const CARD_INSET_PX = 7; // 14px crisp gap between packed cards

export interface GridBox {
  x: number; // 0..11 derived sequentially from 1D list order
  y: number; // 0..N derived sequentially from 1D list order
  w: number; // 2..12 column span
  h: number; // 3..20 row span (40px per row)
}

export interface PackedSlot extends GridBox {
  id: string;
  index: number; // 0..N-1 index in the 1D flat array
}

/**
 * Pure 1D -> 2D Apple Home Screen Contiguous Auto-Packer:
 * Maps a flat ordered array `[item1, item2, item3, ...]` strictly sequentially
 * from top-left `(0, 0)` to bottom-right across the 12-column grid with ZERO
 * arbitrary `(x, y)` coordinates stored and ZERO empty gaps allowed before items.
 */
export function computeContiguousPack(
  widgets: WidgetConfig[],
  sizeOverrides?: Record<string, { w: number; h: number }>
): {
  packedWidgets: WidgetConfig[];
  slotsById: Record<string, PackedSlot>;
  orderedSlots: PackedSlot[];
  totalRows: number;
} {
  let cursorX = 0;
  let cursorY = 0;
  let rowMaxH = 0;

  const slotsById: Record<string, PackedSlot> = {};
  const orderedSlots: PackedSlot[] = [];

  const packedWidgets = widgets.map((w, index) => {
    const ov = sizeOverrides?.[w.id];
    const defaultRows =
      w.vizType === 'kpi' ? 4 : Math.round((w.height || 320) / ROW_PITCH_PX);
    const gw = Math.min(
      GRID_COLS,
      Math.max(2, Math.round(ov?.w ?? w.gridW ?? w.span ?? 6))
    );
    const gh = Math.min(
      20,
      Math.max(3, Math.round(ov?.h ?? w.gridH ?? defaultRows))
    );

    // Wrap to the very next contiguous row if the block exceeds remaining columns in the current row
    if (cursorX + gw > GRID_COLS) {
      cursorX = 0;
      cursorY += rowMaxH;
      rowMaxH = 0;
    }

    const slot: PackedSlot = {
      id: w.id,
      index,
      x: cursorX,
      y: cursorY,
      w: gw,
      h: gh,
    };

    slotsById[w.id] = slot;
    orderedSlots.push(slot);

    cursorX += gw;
    rowMaxH = Math.max(rowMaxH, gh);

    // Strip any persisted (gridX, gridY) coordinates so the 1D array order is the sole source of truth,
    // while exposing derived (gridX, gridY) in memory for rendering.
    return {
      ...w,
      span: gw,
      height: gh * ROW_PITCH_PX,
      gridW: gw,
      gridH: gh,
      gridX: slot.x,
      gridY: slot.y,
    };
  });

  const totalRows = cursorY + rowMaxH;
  return { packedWidgets, slotsById, orderedSlots, totalRows };
}

/**
 * Strips any stored `(gridX, gridY)` coordinates from a widget list when saving to state/backend,
 * guaranteeing a pure 1D array `[item1, item2, ...]` with only `span`/`gridW` and `height`/`gridH`.
 */
export function strip2DCoordinates(widgets: WidgetConfig[]): WidgetConfig[] {
  return widgets.map((w) => {
    const clean = { ...w };
    delete clean.gridX;
    delete clean.gridY;
    return clean;
  });
}

/**
 * Backwards-compatible alias used by read-mode dashboard: always packs the 1D array contiguously.
 */
export function normalizeWidgetsGrid(widgets: WidgetConfig[]): WidgetConfig[] {
  return computeContiguousPack(widgets).packedWidgets;
}

/**
 * Reorders a flat 1D array by moving `fromIndex` to `toIndex`, shifting intermediate items cleanly.
 */
export function reorder1DList<T>(
  list: T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    fromIndex >= list.length ||
    list.length <= 1
  ) {
    return list;
  }
  const clampedTo = Math.max(0, Math.min(list.length - 1, toIndex));
  if (fromIndex === clampedTo) return list;
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(clampedTo, 0, moved);
  return next;
}

/**
 * Computes the live insertion index `0 .. N - 1` (or `0 .. N` when inserting a brand-new item from the palette)
 * from the dragged pointer/card center `(centerX, centerY)` against the currently packed slots:
 * - If dragged past the bottom of all items (or past the right edge of the final row into empty space),
 *   returns the end of the list so the item snaps smoothly into the very next available contiguous slot!
 * - Otherwise finds the row band containing `centerY` and picks the slot along that row in reading order.
 */
export function computeLiveInsertionIndex(
  orderedSlots: PackedSlot[],
  centerX: number,
  centerY: number,
  colPitch: number,
  allowAppendAtEnd = false
): number {
  const n = orderedSlots.length;
  if (n === 0) return 0;

  const maxIndex = allowAppendAtEnd ? n : n - 1;

  // Group slots into contiguous row bands by their `y` coordinate
  const rowBands: { y: number; maxBottom: number; slots: PackedSlot[] }[] = [];
  for (const s of orderedSlots) {
    const existing = rowBands[rowBands.length - 1];
    if (existing && existing.y === s.y) {
      existing.slots.push(s);
      existing.maxBottom = Math.max(existing.maxBottom, (s.y + s.h) * ROW_PITCH_PX);
    } else {
      rowBands.push({
        y: s.y,
        maxBottom: (s.y + s.h) * ROW_PITCH_PX,
        slots: [s],
      });
    }
  }

  const firstBand = rowBands[0];
  if (centerY < firstBand.y * ROW_PITCH_PX) {
    return 0;
  }

  const lastBand = rowBands[rowBands.length - 1];
  // Dropped/dragged below the last row -> snap to very next available contiguous slot at the end!
  if (centerY > lastBand.maxBottom + ROW_PITCH_PX * 0.35) {
    return maxIndex;
  }

  // Find the matching or closest vertical row band
  let activeBand = lastBand;
  for (const band of rowBands) {
    const topPx = band.y * ROW_PITCH_PX;
    if (centerY >= topPx && centerY <= band.maxBottom) {
      activeBand = band;
      break;
    }
    if (centerY < topPx) {
      activeBand = band;
      break;
    }
  }

  // Check if pointer is in empty space to the right of the last item on the final row band
  const bandLast = activeBand.slots[activeBand.slots.length - 1];
  const bandRightEdgePx = (bandLast.x + bandLast.w) * colPitch;
  if (activeBand === lastBand && centerX > bandRightEdgePx + colPitch * 0.35) {
    return maxIndex;
  }

  // Within the row band, compare centerX against each slot's horizontal midpoint
  for (const slot of activeBand.slots) {
    const slotMidX = (slot.x + slot.w * 0.55) * colPitch;
    if (centerX <= slotMidX) {
      return slot.index;
    }
  }

  return Math.min(maxIndex, bandLast.index + (allowAppendAtEnd ? 1 : 0));
}
