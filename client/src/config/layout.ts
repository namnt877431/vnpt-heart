/**
 * World-space layout for Phaser scenes. Each scene's camera zooms so its VIEW
 * rectangle fits the screen's safe area (see core/display.ts fitWorldToRect).
 * Anything outside the view may still be drawn (clouds, terrain) as bleed.
 */
export interface WorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapLayout {
  view: WorldRect;
  /** Island centres (top surface), keyed by stage id. */
  positions: Record<number, { x: number; y: number }>;
  /** Scale applied to island name plates (bigger when the map is zoomed far out). */
  labelScale: number;
}

/**
 * Three staggered island arrangements at their minimum spacing. fitMapLayout picks one for the
 * safe area and spreads it to fill the area. MapScene rebuilds only when the arrangement
 * changes (e.g. phone rotated); otherwise it just moves the islands.
 */
export const MAP_LAYOUTS: Record<'landscape' | 'compact' | 'portrait', MapLayout> = {
  // wide & short: zig-zag left → right (one island per chapter, keyed by Chapter.order)
  landscape: {
    view: { x: 0, y: 0, width: 1820, height: 720 },
    positions: {
      1: { x: 170, y: 470 },
      2: { x: 470, y: 250 },
      3: { x: 770, y: 470 },
      4: { x: 1070, y: 250 },
      5: { x: 1370, y: 470 },
      6: { x: 1660, y: 250 },
    },
    labelScale: 1,
  },
  // about square (small phones, tablets): two staggered bands, the middle island of each band
  // raised, linked like a snake (1 → 3 left to right, 4 → 6 back right to left). Never a straight row.
  compact: {
    view: { x: 20, y: 30, width: 990, height: 1180 },
    positions: {
      1: { x: 180, y: 900 },
      2: { x: 500, y: 760 },
      3: { x: 820, y: 900 },
      4: { x: 840, y: 480 },
      5: { x: 520, y: 340 },
      6: { x: 200, y: 480 },
    },
    labelScale: 1.15,
  },
  // tall & narrow (phones, scrolling): one island per row, zig-zag top → bottom (chapter 1 first)
  portrait: {
    view: { x: 0, y: -60, width: 720, height: 1660 },
    positions: {
      1: { x: 210, y: 200 },
      2: { x: 510, y: 430 },
      3: { x: 210, y: 660 },
      4: { x: 510, y: 890 },
      5: { x: 210, y: 1120 },
      6: { x: 510, y: 1350 },
    },
    labelScale: 1.35,
  },
};

export type MapLayoutMode = keyof typeof MAP_LAYOUTS;

/** How far an arrangement may be spread out to fill its area (more looks sparse). */
const MAX_SPREAD = 1.7;
/**
 * The two plain zig-zags are the map's signature look: kept unless the folded (compact) one is
 * clearly bigger, which only happens on areas close to square.
 */
const PREFER: Partial<Record<MapLayoutMode, number>> = { landscape: 1.15, portrait: 1.15 };

/**
 * Map layout for a free area of `width` × `height` (any unit):
 *  1. pick the arrangement that shows the islands biggest (its base view needs the least zoom-out);
 *  2. spread it along the axis with room to spare, so the islands fill the area instead of
 *     leaving empty bands. Base spacing is never reduced (it is what keeps plates and buildings apart).
 */
export const fitMapLayout = (width: number, height: number): { mode: MapLayoutMode; layout: MapLayout } => {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  let mode: MapLayoutMode = 'landscape';
  let best = -1;
  for (const m of Object.keys(MAP_LAYOUTS) as MapLayoutMode[]) {
    const v = MAP_LAYOUTS[m].view;
    const score = Math.min(w / v.width, h / v.height) * (PREFER[m] ?? 1);
    if (score > best) [best, mode] = [score, m];
  }
  return { mode, layout: spreadLayout(MAP_LAYOUTS[mode], w / h) };
};

/** Stretch the base layout (view and island spacing) towards the area's aspect ratio. */
export const spreadLayout = (base: MapLayout, areaRatio: number): MapLayout => {
  const v = base.view;
  const viewRatio = v.width / v.height;
  const k = Math.min(MAX_SPREAD, Math.max(areaRatio / viewRatio, viewRatio / areaRatio));
  if (k < 1.01) return base;
  const axis: 'x' | 'y' = areaRatio > viewRatio ? 'x' : 'y';
  const size = axis === 'x' ? v.width : v.height;
  const start = axis === 'x' ? v.x : v.y;
  const pts = Object.values(base.positions).map((p) => p[axis]);
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  // keep the designed margins between the outermost islands and the view edges
  const before = lo - start;
  const after = start + size - hi;
  const newSize = size * k;
  const span = hi - lo;
  const f = span > 0 ? (newSize - before - after) / span : 1;
  const newStart = start - (newSize - size) / 2;
  const positions: MapLayout['positions'] = {};
  for (const [id, p] of Object.entries(base.positions)) {
    const moved = newStart + before + (p[axis] - lo) * f;
    positions[Number(id)] = axis === 'x' ? { x: moved, y: p.y } : { x: p.x, y: moved };
  }
  const view = axis === 'x' ? { ...v, x: newStart, width: newSize } : { ...v, y: newStart, height: newSize };
  return { ...base, view, positions };
};

/** Arrangement only (kept for callers that just need the mode). */
export const mapLayoutFor = (width: number, height: number): MapLayoutMode => fitMapLayout(width, height).mode;

/** Boss arena: player on the left, boss on the right, ground at y≈700. */
export const BOSS_VIEW: WorldRect = { x: 110, y: 190, width: 1380, height: 680 };
/** How far terrain/backdrop are drawn beyond the view so wide screens never see an edge. */
export const BOSS_BLEED = 1600;
