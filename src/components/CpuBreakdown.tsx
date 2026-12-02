import { memo } from "react";
import type { CpuMetrics } from "../lib/types";
import { cx, formatMhz, STATUS_STYLES, statusFor } from "../lib/format";

interface Props {
  cpu: CpuMetrics;
  threshold: number;
  compact?: boolean;
}

export const CpuBreakdown = memo(function CpuBreakdown({ cpu, threshold, compact = false }: Props) {
  const maxCols = compact ? 4 : 8;
  return (
    <div className="mt-3 border-t border-line pt-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
        <span className="truncate text-zinc-400" title={cpu.brand}>
          {cpu.brand || "Processor"}
        </span>
        <div className="metric flex items-center gap-2.5 text-zinc-500">
          <span>
            {cpu.physicalCores ? `${cpu.physicalCores}C/${cpu.logicalCores}T` : `${cpu.logicalCores}T`}
          </span>
          {cpu.frequencyMhz > 0 && <span>{formatMhz(cpu.frequencyMhz)}</span>}{cpu.peakCore > 0 && <span title="Peak single-core utilization">peak {cpu.peakCore.toFixed(0)}%</span>}
          {!compact && cpu.loadAverage && (
            <span title="Load average (1m / 5m / 15m)">
              load {cpu.loadAverage.one.toFixed(2)} · {cpu.loadAverage.five.toFixed(2)} ·{" "}
              {cpu.loadAverage.fifteen.toFixed(2)}
            </span>
          )}
        </div>
      </div>

      {cpu.perCore.length > 0 && (
        <div
          className="grid gap-1.5"
          style={{
            gridTemplateColumns: `repeat(${Math.min(Math.max(cpu.perCore.length, 2), maxCols)}, minmax(0, 1fr))`,
          }}
        >
          {cpu.perCore.map((val, idx) => {
            const st = STATUS_STYLES[statusFor(val, threshold, 20)];
            return (
              <div
                key={idx}
                title={`Core ${idx}: ${val.toFixed(1)}%`}
                className="rounded border border-line/80 bg-base/70 px-1.5 py-1"
              >
                <div className="metric flex items-center justify-between text-[10px]">
                  <span className="text-zinc-600">C{idx}</span>
                  <span className={cx("font-medium", st.text)}>{val.toFixed(0)}%</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-800/90">
                  <div
                    className={cx("h-full rounded-full transition-[width] duration-300", st.bg)}
                    style={{ width: `${Math.min(Math.max(val, 0), 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});