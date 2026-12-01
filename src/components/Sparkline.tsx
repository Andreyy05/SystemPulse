import { memo, useId } from "react";
import { areaPath, monotonePath, toPoints } from "../lib/chart";

interface Props {
  values: number[];
  slots: number;
  color: string;
  /** Fixed max (e.g. 100 for %). Omit to auto-scale. */
  max?: number;
  height?: number;
}

const W = 240;

export const Sparkline = memo(function Sparkline({ values, slots, color, max, height = 44 }: Props) {
  const id = useId();
  const top = max ?? Math.max(...values, 1) * 1.15;
  const pts = toPoints(values, slots, W, height, top);
  const line = monotonePath(pts);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="h-11 w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {pts.length > 1 && (
        <>
          <path d={areaPath(line, pts, height)} fill={`url(#${id})`} />
          <path d={line} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
});