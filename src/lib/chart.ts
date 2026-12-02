// Path builders shared by the sparkline and area charts.

export interface Pt {
  x: number;
  y: number;
}

/** Monotone cubic (Fritsch-Carlson) path: smooth, never overshoots the data. */
export function monotonePath(pts: Pt[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
  if (n === 2) return `M${pts[0].x},${pts[0].y}L${pts[1].x},${pts[1].y}`;

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1].y - pts[i].y) / dx[i];
  }
  const m: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  m[n - 1] = slope[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / slope[i];
    const b = m[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * slope[i];
      m[i + 1] = t * b * slope[i];
    }
  }

  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${(pts[i].x + h).toFixed(2)},${(pts[i].y + m[i] * h).toFixed(2)} ${(pts[i + 1].x - h).toFixed(2)},${(
      pts[i + 1].y - m[i + 1] * h
    ).toFixed(2)} ${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`;
  }
  return d;
}

/**
 * Maps values onto a fixed number of right-aligned slots so new samples always
 * enter from the right edge and the time axis stays stable while filling up.
 */
export function toPoints(values: number[], slots: number, width: number, height: number, max: number, pad = 2): Pt[] {
  const step = slots > 1 ? width / (slots - 1) : width;
  const offset = Math.max(slots - values.length, 0);
  const usable = height - pad * 2;
  return values.slice(-slots).map((v, i) => ({
    x: (offset + i) * step,
    y: pad + usable - (Math.min(Math.max(v, 0), max) / (max || 1)) * usable,
  }));
}

export function areaPath(line: string, pts: Pt[], height: number): string {
  if (pts.length < 2) return "";
  return `${line}L${pts[pts.length - 1].x.toFixed(2)},${height}L${pts[0].x.toFixed(2)},${height}Z`;
}

export interface SeriesStats {
  min: number;
  avg: number;
  peak: number;
}

export function seriesStats(values: number[]): SeriesStats {
  if (values.length === 0) return { min: 0, avg: 0, peak: 0 };
  let min = Infinity;
  let peak = -Infinity;
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > peak) peak = v;
    sum += v;
  }
  return { min, avg: sum / values.length, peak };
}