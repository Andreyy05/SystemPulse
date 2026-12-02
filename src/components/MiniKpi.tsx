import { memo, type ReactNode } from "react";
import { Sparkline } from "./Sparkline";
import { cx, STATUS_STYLES, type Status } from "../lib/format";

export interface MiniKpiProps {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  sub: ReactNode;
  status: Status;
  spark: number[];
  sparkMax?: number;
  sparkColor?: string;
  slots: number;
  progress?: number;
  onClick?: () => void;
}

export const MiniKpi = memo(function MiniKpi({
  label,
  icon,
  value,
  unit,
  sub,
  status,
  spark,
  sparkMax,
  sparkColor,
  slots,
  progress,
  onClick,
}: MiniKpiProps) {
  const s = STATUS_STYLES[status];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 flex-col rounded-xl border border-line bg-card p-3 text-left transition-colors hover:border-zinc-700"
    >
      <div className="flex w-full items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="text-zinc-500 [&>svg]:h-3.5 [&>svg]:w-3.5">{icon}</span>
        <span className="truncate font-medium">{label}</span>
        <span className={cx("ml-auto h-1.5 w-1.5 shrink-0 rounded-full", s.dot)} />
      </div>
      <div className="mt-2 flex items-baseline gap-0.5">
        <span className={cx("metric text-xl leading-none font-semibold tracking-tight", s.text)}>
          {value}
        </span>
        {unit && <span className="metric text-xs text-zinc-500">{unit}</span>}
      </div>
      <div className="mt-1 w-full truncate text-[10.5px] text-zinc-500">{sub}</div>
      {progress !== undefined && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-zinc-800/80">
          <div
            className={cx("h-full rounded-full transition-[width] duration-500", s.bg)}
            style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }}
          />
        </div>
      )}
      <div className="-mx-0.5 mt-2 w-full">
        <Sparkline
          values={spark}
          slots={slots}
          max={sparkMax}
          color={sparkColor ?? s.stroke}
          height={28}
        />
      </div>
    </button>
  );
});