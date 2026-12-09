export type DrawingToolType =
  | 'horizontal_line'
  | 'parallel_channel'
  | 'pitchfan'
  | 'pitchfork'
  | 'price_range'
  | 'ray'
  | 'rectangle'
  | 'trend_angle'
  | 'trend_line'
  | 'triangle'
  | 'vertical_line';

export interface DrawingToolDef {
  id: DrawingToolType;
  label: string;
  requiredPoints: 1 | 2 | 3;
  defaultColor: string;
}

export const DRAWING_TOOLS: readonly DrawingToolDef[] = [
  { id: 'horizontal_line', label: 'Horizontal line', requiredPoints: 1, defaultColor: '#38bdf8' },
  { id: 'parallel_channel', label: 'Parallel Channel', requiredPoints: 3, defaultColor: '#38bdf8' },
  { id: 'pitchfan', label: 'Pitchfan', requiredPoints: 3, defaultColor: '#a78bfa' },
  { id: 'pitchfork', label: 'Pitchfork', requiredPoints: 3, defaultColor: '#f59e0b' },
  { id: 'price_range', label: 'Price Range', requiredPoints: 2, defaultColor: '#10b981' },
  { id: 'ray', label: 'Ray', requiredPoints: 2, defaultColor: '#38bdf8' },
  { id: 'rectangle', label: 'Rectangle', requiredPoints: 2, defaultColor: '#38bdf8' },
  { id: 'trend_angle', label: 'Trend Angle', requiredPoints: 2, defaultColor: '#60a5fa' },
  { id: 'trend_line', label: 'Trend Line', requiredPoints: 2, defaultColor: '#38bdf8' },
  { id: 'triangle', label: 'Triangle', requiredPoints: 3, defaultColor: '#f472b6' },
  { id: 'vertical_line', label: 'Vertical line', requiredPoints: 1, defaultColor: '#38bdf8' },
] as const;

export const DRAWING_TOOL_MAP: Record<DrawingToolType, DrawingToolDef> = Object.fromEntries(
  DRAWING_TOOLS.map((t) => [t.id, t])
) as Record<DrawingToolType, DrawingToolDef>;

export interface DrawingAnchor {
  timeSec: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  type: DrawingToolType;
  points: DrawingAnchor[];
  color: string;
  createdAt: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ProjectedLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function extendRayToBounds(
  origin: ScreenPoint,
  through: ScreenPoint,
  width: number,
  height: number
): ScreenPoint {
  const dx = through.x - origin.x;
  const dy = through.y - origin.y;
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
    return { x: width, y: origin.y };
  }

  let tMax = Number.POSITIVE_INFINITY;
  if (dx > 1e-4) tMax = Math.min(tMax, (width - origin.x) / dx);
  else if (dx < -1e-4) tMax = Math.min(tMax, (0 - origin.x) / dx);

  if (dy > 1e-4) tMax = Math.min(tMax, (height - origin.y) / dy);
  else if (dy < -1e-4) tMax = Math.min(tMax, (0 - origin.y) / dy);

  if (!Number.isFinite(tMax) || tMax <= 0) {
    return through;
  }

  return {
    x: origin.x + dx * tMax,
    y: origin.y + dy * tMax,
  };
}

export function computeParallelChannelLines(
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint
): {
  baseLine: ProjectedLine;
  parallelLine: ProjectedLine;
  midLine: ProjectedLine;
  polygonPoints: ScreenPoint[];
} {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const lenSq = dx * dx + dy * dy;

  // Offset perpendicular to line p1->p2 or direct vertical/screen offset to p3
  let ox = 0;
  let oy = p3.y - p1.y;
  if (lenSq > 1e-3) {
    const t = ((p3.x - p1.x) * dx + (p3.y - p1.y) * dy) / lenSq;
    const projX = p1.x + t * dx;
    const projY = p1.y + t * dy;
    ox = p3.x - projX;
    oy = p3.y - projY;
  }

  const p1b = { x: p1.x + ox, y: p1.y + oy };
  const p2b = { x: p2.x + ox, y: p2.y + oy };

  return {
    baseLine: { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y },
    parallelLine: { x1: p1b.x, y1: p1b.y, x2: p2b.x, y2: p2b.y },
    midLine: {
      x1: (p1.x + p1b.x) / 2,
      y1: (p1.y + p1b.y) / 2,
      x2: (p2.x + p2b.x) / 2,
      y2: (p2.y + p2b.y) / 2,
    },
    polygonPoints: [p1, p2, p2b, p1b],
  };
}

export function computePitchforkGeometry(
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint,
  width: number,
  height: number
): {
  median: ProjectedLine;
  upperProng: ProjectedLine;
  lowerProng: ProjectedLine;
  handleBar: ProjectedLine;
} {
  const mid = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
  const medianEnd = extendRayToBounds(p1, mid, width, height);
  const dx = medianEnd.x - p1.x;
  const dy = medianEnd.y - p1.y;

  const upperEnd = extendRayToBounds(p2, { x: p2.x + dx, y: p2.y + dy }, width, height);
  const lowerEnd = extendRayToBounds(p3, { x: p3.x + dx, y: p3.y + dy }, width, height);

  return {
    median: { x1: p1.x, y1: p1.y, x2: medianEnd.x, y2: medianEnd.y },
    upperProng: { x1: p2.x, y1: p2.y, x2: upperEnd.x, y2: upperEnd.y },
    lowerProng: { x1: p3.x, y1: p3.y, x2: lowerEnd.x, y2: lowerEnd.y },
    handleBar: { x1: p2.x, y1: p2.y, x2: p3.x, y2: p3.y },
  };
}

export function computePitchfanGeometry(
  p1: ScreenPoint,
  p2: ScreenPoint,
  p3: ScreenPoint,
  width: number,
  height: number
): {
  rays: ProjectedLine[];
  handleBar: ProjectedLine;
} {
  const mid = { x: (p2.x + p3.x) / 2, y: (p2.y + p3.y) / 2 };
  const q1 = { x: (p2.x + mid.x) / 2, y: (p2.y + mid.y) / 2 };
  const q3 = { x: (mid.x + p3.x) / 2, y: (mid.y + p3.y) / 2 };

  const targets = [p2, q1, mid, q3, p3];
  const rays = targets.map((pt) => {
    const end = extendRayToBounds(p1, pt, width, height);
    return { x1: p1.x, y1: p1.y, x2: end.x, y2: end.y };
  });

  return {
    rays,
    handleBar: { x1: p2.x, y1: p2.y, x2: p3.x, y2: p3.y },
  };
}

export function computeTrendAngleDeg(p1: ScreenPoint, p2: ScreenPoint): number {
  const dx = p2.x - p1.x;
  const dy = p1.y - p2.y; // Invert screen Y so upward slope is positive angle
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return Math.round(angle * 10) / 10;
}

const STORAGE_KEY_PREFIX = 'option_trading_drawings_v1_';

export function loadDrawingsForSymbol(symbol: string): ChartDrawing[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${symbol}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ChartDrawing =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ChartDrawing).id === 'string' &&
        typeof (item as ChartDrawing).type === 'string' &&
        Array.isArray((item as ChartDrawing).points)
    );
  } catch {
    return [];
  }
}

export function saveDrawingsForSymbol(symbol: string, drawings: readonly ChartDrawing[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${symbol}`, JSON.stringify(drawings));
  } catch {
    // Ignore storage quota errors
  }
}
