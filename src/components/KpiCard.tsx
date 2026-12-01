import type { ReactNode } from "react";
import { Sparkline } from "./Sparkline";
import { cx, STATUS_STYLES, type Status } from "../lib/format";

interface Props {
  label: string;
  icon: ReactNode;
  value: string;
  unit?: string;
  status: Status;
  detail: ReactNode;
  footer?: ReactNode;
  spark: number[];
  sparkMax?: number;
  sparkColor?: string;
  slots: number;
  /** 0-100 progress bar; omitted for non-percentage metrics. */
  progress?: number;
}

export function KpiCard({ label, icon, value, unit, status, detail, footer, spark, sparkMax, sparkColor, slots, progress }: Props) {
  const s = STATUS_STYLES[status];
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-line bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>
        <span className="font-medium tracking-tight text-zinc-400">{label}</span>
        <span className={cx("ml-auto h-1.5 w-1.5 rounded-full transition-colors", s.dot)} />
      </div>
      <div className="mt-3 flex items-baseline gap-1">
        <span className={cx("metric text-[28px] leading-none font-semibold tracking-tight transition-colors", s.text)}>{value}</span>
        {unit && <span className="metric text-sm text-zinc-500">{unit}</span>}
      </div>
      <div className="mt-1.5 truncate text-xs text-zinc-500">{detail}</div>
      {progress !== undefined && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-zinc-800/80">
          <div
            className={cx("h-full rounded-full transition-[width,background-color] duration-500", s.bg)}
            style={{ width: `${Math.min(Math.max(progress, 0), 100)}%` }}
          />
        </div>
      )}
      <div className="-mx-1 mt-3">
        <Sparkline values={spark} slots={slots} max={sparkMax} color={sparkColor ?? s.stroke} />
      </div>
      {footer && <div className="mt-2 text-[11px] text-zinc-600">{footer}</div>}
    </div>
  );
}