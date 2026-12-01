import { memo, useId, useMemo, useRef, useState } from "react";
import { areaPath, monotonePath, toPoints } from "../lib/chart";
import { formatTime } from "../lib/format";

export interface Series {
  key: string;
  label: string;
  color: string;
  values: number[];
  /** Draw a filled area under the line (default true). */
  area?: boolean;
  format: (v: number) => string;
}

interface Props {
  series: Series[];
  timestamps: number[];
  slots: number;
  max?: number;
  height?: number;
  /** Horizontal reference line, e.g. the alert threshold. */
  threshold?: number;
}

const W = 600;
const GRID = [0.25, 0.5, 0.75];

export const AreaChart = memo(function AreaChart({ series, timestamps, slots, max = 100, height = 180, threshold }: Props) {
  const gid = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const paths = useMemo(
    () =>
      series.map((s) => {
        const pts = toPoints(s.values, slots, W, height, max, 4);
        const line = monotonePath(pts);
        return { ...s, pts, line, fill: s.area === false ? "" : areaPath(line, pts, height) };
      }),
    [series, slots, height, max],
  );

  const count = timestamps.length;
  const offset = Math.max(slots - count, 0);
  const step = W / Math.max(slots - 1, 1);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || count === 0) return;
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const idx = Math.round(x / step) - offset;
    setHover(idx >= 0 && idx < count ? idx : null);
  };

  const hoverX = hover !== null ? (offset + hover) * step : 0;
  const thresholdY = threshold !== undefined ? 4 + (height - 8) * (1 - Math.min(threshold, max) / max) : null;

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="block w-full"
        style={{ height }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          {paths.map((p) => (
            <linearGradient key={p.key} id={`${gid}-${p.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={p.color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={p.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {GRID.map((g) => (
          <line key={g} x1={0} x2={W} y1={height * g} y2={height * g} stroke="#27272A" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        ))}
        {thresholdY !== null && (
          <line x1={0} x2={W} y1={thresholdY} y2={thresholdY} stroke="#FB7185" strokeOpacity={0.45} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
        )}
        {paths.map((p) => p.fill && <path key={`${p.key}-a`} d={p.fill} fill={`url(#${gid}-${p.key})`} />)}
        {paths.map((p) => (
          <path key={p.key} d={p.line} fill="none" stroke={p.color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        ))}
        {hover !== null && (
          <line x1={hoverX} x2={hoverX} y1={0} y2={height} stroke="#52525B" vectorEffect="non-scaling-stroke" />
        )}
      </svg>

      <div className="pointer-events-none absolute inset-y-0 right-0 flex flex-col justify-between py-0.5 text-[10px] text-zinc-600 tabular-nums">
        <span>{max === 100 ? "100%" : ""}</span>
        <span>{max === 100 ? "50%" : ""}</span>
        <span>{max === 100 ? "0%" : ""}</span>
      </div>

      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 rounded-md border border-line bg-zinc-950/95 px-2.5 py-1.5 text-xs shadow-xl"
          style={{
            left: `${(hoverX / W) * 100}%`,
            transform: hoverX / W > 0.7 ? "translateX(calc(-100% - 10px))" : "translateX(10px)",
          }}
        >
          <div className="mb-1 font-mono text-[10px] text-zinc-500 tabular-nums">{formatTime(timestamps[hover])}</div>
          {paths.map((p) => (
            <div key={p.key} className="flex items-center gap-2 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.color }} />
              <span className="text-zinc-400">{p.label}</span>
              <span className="ml-auto pl-3 font-mono text-zinc-100 tabular-nums">{p.format(p.values[hover] ?? 0)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});